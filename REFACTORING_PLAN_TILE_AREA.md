# Refactoring Plan: TileArea Architecture

## Overview

Рефакторинг текущей архитектуры для разделения концепции Tile (данные) и TileArea (размещение).

### Current Architecture
```typescript
type Cell {
  position: CellPosition
  tile: Tile | null  // Tile содержит position и size
}

type Tile {
  id: string
  boardId: string | null
  position: CellPosition | null
  size: TileAreaSize
}
```

### Target Architecture
```typescript
type Cell {
  position: CellPosition
  tileArea: TileArea | null  // Разделение данных и размещения
}

type TileArea {
  position: CellPosition  // Top-left corner
  size: TileAreaSize
  tile: Tile  // Ссылка на данные
}

type Tile {
  id: string
  title: string
  // Без position/size - это в TileArea
}
```

## Benefits

1. **Separation of Concerns**: Tile = данные, TileArea = размещение
2. **Flexibility**: Один tile может иметь разные размеры в разных контекстах
3. **Cleaner Pool**: Pool содержит Tile без metadata размещения
4. **Better Type Safety**: Невозможно создать tile с position но без size

## Implementation Plan

---

## Phase 1: GraphQL Schema (API Layer)

### File: `/api/src/board/schema.graphql`

#### 1.1 Add TileArea type

```graphql
"""
TileArea - represents a tile placement on the board
Separates placement metadata from tile data
"""
type TileArea {
  position: CellPosition!
  size: TileAreaSize!
  tile: Tile!
}
```

#### 1.2 Update Tile type

```graphql
"""
Tile - represents tile data without placement metadata
"""
type Tile {
  id: ID!
  title: String!
  # REMOVED: boardId, position, size
}
```

#### 1.3 Update Cell type

```graphql
"""
A single cell in the board grid
"""
type Cell {
  position: CellPosition!
  tileArea: TileArea  # Changed from 'tile'
}
```

#### 1.4 Update Imprint type

```graphql
"""
Imprint - Aggregate root containing board and available tile pool
Pool now contains pure Tile objects without placement metadata
"""
type Imprint {
  id: ID!
  board: Board!
  pool: [Tile!]!  # Pure tiles without position/size
}
```

#### 1.5 Update AreaState input/output types

```graphql
"""
AreaState - state for area operations
Now includes tileId since Tile no longer has placement data
"""
type AreaState {
  tileId: String!  # NEW: explicit tile reference
  position: CellPosition!
  size: TileAreaSize!
}

input AreaStateInput {
  tileId: String!  # NEW
  position: CellPositionInput!
  size: TileAreaSize!
}
```

#### 1.6 Update RowTilePosition

```graphql
"""
RowTilePosition - tile position in a row
Now only needs tileId since size is in TileArea
"""
type RowTilePosition {
  tileId: String!
  x: Int!
  size: TileAreaSize!  # Keep for UNDO restoration
}
```

---

## Phase 2: Shared Types (shared/board-actions)

### File: `/shared/board-actions/src/types.ts`

#### 2.1 Add TileArea interface

```typescript
export interface TileArea {
  position: {
    x: number
    rowId: string
  }
  size: string  // TileAreaSize
  tile: Tile
}
```

#### 2.2 Update Tile interface

```typescript
export interface Tile {
  id: string
  title: string
  // REMOVED: boardId, position, size
}
```

#### 2.3 Update Cell interface

```typescript
export interface Cell {
  position: {
    x: number
    rowId: string
  }
  tileArea: TileArea | null  // Changed from 'tile'
}
```

#### 2.4 Update AreaState interface

```typescript
export interface AreaState {
  tileId: string  // NEW: explicit tile reference
  position: {
    x: number
    rowId: string
  }
  size: string
}
```

---

## Phase 3: Helper Functions

### File: `/shared/board-actions/src/helpers.ts`

#### 3.1 Update findTileInImprint

```typescript
/**
 * Find tile anywhere in imprint (pool or board)
 * Now searches pool and board.cells.tileArea
 */
export function findTileInImprint(imprint: Imprint, tileId: string): Tile | undefined {
  // Check pool first
  const poolTile = imprint.pool.find((t) => t.id === tileId)
  if (poolTile) return poolTile

  // Check board cells (now in tileArea)
  const cell = imprint.board.cells.find((c) => c.tileArea?.tile.id === tileId)
  return cell?.tileArea?.tile ?? undefined
}
```

#### 3.2 Add new helper: createTileArea

```typescript
/**
 * Create TileArea from tile and placement metadata
 */
export function createTileArea(
  tile: Tile,
  position: { x: number; rowId: string },
  size: string
): TileArea {
  return {
    position,
    size,
    tile,
  }
}
```

#### 3.3 Remove tileForPool (no longer needed)

Pool now contains pure Tiles, no transformation needed.

---

## Phase 4: Shared Actions Refactoring

### 4.1 PLACE_TILE

**File**: `/shared/board-actions/src/tileAreas/place.ts`

**Changes**:

```typescript
// Before
function commit(imprint: Imprint, change: AreaChange): Imprint {
  const tile = findTileInImprint(imprint, item.tileId)!
  const updatedTile: Tile = {
    ...tile,
    boardId: imprint.board.id,
    position: item.after!.position,
    size: item.after!.size,
  }
  // Update cells with tile
}

// After
function commit(imprint: Imprint, change: AreaChange): Imprint {
  const item = change.diff[0]
  const tile = findTileInImprint(imprint, item.after!.tileId)!

  // Create TileArea for placement
  const tileArea = createTileArea(
    tile,
    item.after!.position,
    item.after!.size
  )

  // Update cells with tileArea
  const newCells = updateBoardCellsAfterPlacement(imprint.board, tileArea)

  // Remove tile from pool
  const newPool = imprint.pool.filter((t) => t.id !== item.after!.tileId)

  return { ...imprint, board: { ...imprint.board, cells: newCells }, pool: newPool }
}

function revertCommit(imprint: Imprint, change: AreaChange): Imprint {
  const item = change.diff[0]

  // Find tileArea on board
  const cell = imprint.board.cells.find((c) => c.tileArea?.tile.id === item.tileId)
  const tileArea = cell?.tileArea

  if (!tileArea) return imprint

  // Remove tileArea from board
  const newCells = imprint.board.cells.map((cell) => {
    if (cell.tileArea?.tile.id === item.tileId) {
      return { ...cell, tileArea: null }
    }
    return cell
  })

  // Add pure tile to pool
  const newPool = [...imprint.pool, tileArea.tile]

  return { ...imprint, board: { ...imprint.board, cells: newCells }, pool: newPool }
}
```

### 4.2 REMOVE_TILE

**File**: `/shared/board-actions/src/tileAreas/remove.ts`

**Changes**: Inverse of PLACE_TILE
- USER: Remove tileArea from board, add tile to pool
- UNDO: Find tile in pool, create tileArea, place on board, remove from pool

### 4.3 RESIZE_TILE

**File**: `/shared/board-actions/src/tileAreas/resize.ts`

**Changes**:
- Find tileArea on board
- Create new tileArea with same tile but new size/position
- Update cells

### 4.4 SWAP_TILE

**File**: `/shared/board-actions/src/tileAreas/swap.ts`

**Changes**:
- Find two tileAreas
- Swap their positions (keep same tiles and sizes, or swap sizes too?)
- Update cells

### 4.5 REMOVE_ROW

**File**: `/shared/board-actions/src/rows/remove.ts`

**Changes**:

```typescript
// USER: Remove row, collect tiles from tileAreas
function commit(imprint: Imprint, change: RowChange): Imprint {
  const item = change.diff[0]

  // Find all tiles in the row (from tileAreas)
  const tilesInRow = imprint.board.cells
    .filter((c) => c.position.rowId === item.rowId && c.tileArea)
    .map((c) => c.tileArea!.tile)  // Extract pure tiles

  // ... remove row logic ...

  // Add pure tiles to pool
  const newPool = [...imprint.pool, ...tilesInRow]

  return { ...imprint, board: { ... }, pool: newPool }
}

// UNDO: Restore row and recreate tileAreas
function revertCommit(imprint: Imprint, change: RowChange): Imprint {
  // ... restore row logic ...

  if (item.after!.tiles && item.after!.tiles.length > 0) {
    for (const tilePos of item.after!.tiles) {
      const tile = updatedPool.find((t) => t.id === tilePos.tileId)
      if (!tile) continue

      // Create tileArea for restored placement
      const tileArea = createTileArea(
        tile,
        { x: tilePos.x, rowId: item.rowId },
        tilePos.size
      )

      // Update cells with tileArea
      updatedCells = updatedCells.map((cell) => {
        if (cell.position.rowId === item.rowId && cell.position.x === tilePos.x) {
          return { ...cell, tileArea }
        }
        return cell
      })

      // Remove from pool
      updatedPool = updatedPool.filter((t) => t.id !== tilePos.tileId)
    }
  }

  return { ...imprint, board: { ..., cells: updatedCells }, pool: updatedPool }
}
```

---

## Phase 5: App-Level Actions

### Files: All 6 app-level action files

Since app-level now just proxies to shared, most changes are in type casting:

```typescript
// Example: app/features/board/actions/tileAreas/place.ts

export function createCommit(imprint: Imprint, tileId: string, position: Position): AreaChange {
  const tile = findTileInPool(imprint.pool, tileId)
  if (!tile) {
    throw new Error(`Tile ${tileId} not found in pool`)
  }

  const change: AreaChange = {
    diff: [
      {
        tileId: tile.id,  // Now explicit
        before: null,
        after: {
          tileId: tile.id,  // NEW: explicit in AreaState
          position,
          size: tile.size,  // Get default size from... where?
        },
      },
    ],
    meta: {
      operationType: "PLACE_TILE",
      source: DiffSource.USER,
    },
  }

  return change
}
```

**Problem**: Where does default tile size come from?

**Options**:
1. Add `defaultSize: TileAreaSize` to Tile type
2. Pass size as parameter to createCommit
3. Have TileExplorer track preferred sizes

---

## Phase 6: App Types Update

### File: `/app/types/board.ts`

Mirror the shared types:

```typescript
import type {
  Tile as SharedTile,
  TileArea as SharedTileArea,
  Cell as SharedCell,
  // ...
} from "shared-board-actions"

export type Tile = SharedTile
export type TileArea = SharedTileArea
export type Cell = SharedCell
// ...
```

---

## Phase 7: Component Updates

### 7.1 TileExplorer Component

**File**: `/app/features/board/components/layoutEditor/TileExplorer/TileExplorer.tsx`

**Changes**:
- Receives `tiles: Tile[]` (pure tiles without placement)
- Each tile needs a visual representation without size info
- **Decision needed**: How to determine drag size? Options:
  1. Tile has `defaultSize` property
  2. User selects size before dragging
  3. Always drag as 1x1, resize after

### 7.2 Board Component

**File**: `/app/features/board/components/layoutEditor/board/Board.tsx`

**Changes**:
- Cells now have `cell.tileArea` instead of `cell.tile`
- BoardTile component receives `tileArea` prop

### 7.3 BoardCell Component

**File**: `/app/features/board/components/layoutEditor/board/BoardCell.tsx`

**Changes**:

```typescript
// Before
interface BoardCellProps {
  cell: Cell
  tile?: Tile
}

// After
interface BoardCellProps {
  cell: Cell
  tileArea?: TileArea
}
```

### 7.4 BoardTile Component

**File**: `/app/features/board/components/layoutEditor/board/BoardTile.tsx`

**Changes**:

```typescript
// Before
interface BoardTileProps {
  tile: Tile
  // ...
}

// After
interface BoardTileProps {
  tileArea: TileArea
  // ...
}

export function BoardTile({ tileArea, ... }: BoardTileProps) {
  const { tile, position, size } = tileArea
  const { width, height } = sizeToWidthHeight(size)

  return (
    <div>
      {tile.title}
      {/* ... */}
    </div>
  )
}
```

### 7.5 TileItem Component

**File**: `/app/features/board/components/layoutEditor/TileExplorer/TileItem.tsx`

**Changes**:

```typescript
// Before
interface TileItemProps {
  tile: Tile  // Had size
}

// After
interface TileItemProps {
  tile: Tile  // Pure tile
  displaySize?: TileAreaSize  // Optional display preference
}

export function TileItem({ tile, displaySize = "w1h1" }: TileItemProps) {
  const { width, height } = sizeToWidthHeight(displaySize)

  return (
    <div>
      {tile.title}
      <div>Size: {width}×{height}</div>
    </div>
  )
}
```

---

## Phase 8: Utility Functions

### File: `/app/utils/board.ts`

Update all functions that work with tiles:

```typescript
// Before
export function getTileAt(cells: Cell[], x: number, rowId: string): Tile | undefined {
  return cells.find(c => c.position.x === x && c.position.rowId === rowId)?.tile
}

// After
export function getTileAreaAt(cells: Cell[], x: number, rowId: string): TileArea | undefined {
  return cells.find(c => c.position.x === x && c.position.rowId === rowId)?.tileArea
}
```

---

## Phase 9: API Implementation (Resolver)

### File: `/api/src/board/board.resolver.ts`

Update resolver to return new structure:

```typescript
@Query(() => Imprint)
imprint(@Args('id') id: string): Imprint {
  const board = this.boardService.getBoard(id)

  // Transform internal data to GraphQL types
  const cells = board.cells.map(cell => ({
    position: cell.position,
    tileArea: cell.tile ? {
      position: cell.tile.position,
      size: cell.tile.size,
      tile: {
        id: cell.tile.id,
        title: cell.tile.title || cell.tile.id,  // Default title
      }
    } : null
  }))

  // Pool contains pure tiles
  const pool = board.tiles
    .filter(t => !t.boardId)
    .map(t => ({
      id: t.id,
      title: t.title || t.id,
    }))

  return {
    id: board.id,
    board: { ...board, cells },
    pool,
  }
}
```

---

## Phase 10: Data Migration (if needed)

If database stores tiles with boardId/position/size:

### Option A: Transform on read/write (adapter pattern)

```typescript
// In repository layer
class BoardRepository {
  // Read from DB: Tile with position/size
  // Transform to: TileArea with pure Tile

  async getBoard(id: string): Promise<Imprint> {
    const dbBoard = await this.db.board.findUnique({ ... })

    // Transform tiles to tileAreas
    const cells = dbBoard.cells.map(cell => ({
      position: cell.position,
      tileArea: cell.tile ? {
        position: cell.tile.position!,
        size: cell.tile.size!,
        tile: {
          id: cell.tile.id,
          title: cell.tile.title,
        }
      } : null
    }))

    return { ...dbBoard, cells }
  }
}
```

### Option B: Database migration

Depends on database schema - might not be needed if using document store.

---

## Implementation Order

### Week 1: Foundation
1. ✅ GraphQL schema updates (Phase 1)
2. ✅ Shared types (Phase 2)
3. ✅ Helper functions (Phase 3)
4. ✅ Unit tests for helpers

### Week 2: Core Actions
5. ✅ PLACE_TILE refactor (Phase 4.1)
6. ✅ REMOVE_TILE refactor (Phase 4.2)
7. ✅ RESIZE_TILE refactor (Phase 4.3)
8. ✅ Unit tests for tile actions

### Week 3: Row Actions & App Layer
9. ✅ REMOVE_ROW refactor (Phase 4.5)
10. ✅ INSERT_ROW validation (Phase 4 - minor)
11. ✅ App-level actions update (Phase 5)
12. ✅ Integration tests

### Week 4: Components & Polish
13. ✅ Component updates (Phase 7)
14. ✅ Utility updates (Phase 8)
15. ✅ API resolver (Phase 9)
16. ✅ E2E tests
17. ✅ Performance testing

---

## Critical Decisions Needed

### Decision 1: Default Tile Size

**Question**: Where does the default size come from when dragging from TileExplorer?

**Options**:
- **A**: Add `defaultSize: TileAreaSize` to Tile type
- **B**: TileExplorer allows selecting size before drag
- **C**: Always place as 1x1, user resizes after

**Recommendation**: Option B - TileExplorer shows size selector

### Decision 2: Tile Title

**Question**: Where does tile title come from?

**Options**:
- **A**: User provides title when creating tile
- **B**: Auto-generate from ID
- **C**: Optional, defaults to ID

**Recommendation**: Option C - optional title field

### Decision 3: Backward Compatibility

**Question**: Do we need to support old format during transition?

**Options**:
- **A**: Big bang - switch all at once
- **B**: Adapter pattern - support both formats
- **C**: Feature flag - gradual rollout

**Recommendation**: Option A for smaller codebase, Option B for production

---

## Risks & Mitigation

### Risk 1: Breaking Changes Everywhere
**Impact**: High
**Mitigation**:
- Comprehensive unit tests before starting
- Type system will catch most errors
- Incremental commits with rollback points

### Risk 2: Performance Degradation
**Impact**: Medium
**Mitigation**:
- Profile before/after
- TileArea is just composition, no extra overhead
- Consider memoization for tile lookups

### Risk 3: Data Loss
**Impact**: High
**Mitigation**:
- Backup current data
- Test migration on copy first
- Rollback plan ready

---

## Testing Strategy

### Unit Tests
- All helper functions (findTileInImprint, createTileArea)
- Each action (commit, revertCommit, canCommit)
- Type conversions

### Integration Tests
- Full operation cycles (PLACE → UNDO → REDO)
- Row operations with tiles
- Pool management

### E2E Tests
- User drags tile from explorer
- User resizes tile on board
- User removes row with tiles
- UNDO/REDO all operations

---

## Rollback Plan

If critical issues found:

1. **Immediate**: Revert GraphQL schema
2. **Git**: `git revert` commit range
3. **Database**: Restore from backup (if migrated)
4. **Cache**: Clear all client caches

---

## Success Metrics

- ✅ All tests passing
- ✅ No TypeScript errors
- ✅ Performance baseline maintained
- ✅ 100% feature parity with current implementation
- ✅ Cleaner type definitions
- ✅ Easier to add new tile types

---

## Post-Refactoring Benefits

1. **Extensibility**: Easy to add tile variants (e.g., colored tiles)
2. **Reusability**: Same tile can be placed multiple times with different sizes
3. **Type Safety**: Impossible to have tile with position but no size
4. **Testing**: Easier to mock pure Tile vs Tile with metadata
5. **API Clarity**: Clear separation between data and placement

---

## Next Steps

1. Review this plan with team
2. Resolve critical decisions (default size, title source)
3. Set up feature branch
4. Begin Phase 1 (GraphQL schema)
5. Checkpoint after each phase

---

*Plan created: December 8, 2025*
*Last updated: December 8, 2025*
