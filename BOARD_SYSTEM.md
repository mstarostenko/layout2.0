# Board System - Frontend Skeleton

This document describes the frontend skeleton implementation for the collaborative Board and TileExplorer system.

## 📋 Overview

The Board system is a collaborative tile management interface where users can:
- Drag tiles from a TileExplorer sidebar onto a grid-based Board
- Resize tiles from 1×1 up to 3×3
- Swap tiles within the Board (with/without maintaining sizes)
- See real-time updates from other users
- Handle conflicts with optimistic UI updates

## 🏗️ Architecture

### Frontend Stack
- **React Router v7** - Routing and SSR
- **Apollo Client** - GraphQL client with optimistic updates
- **TypeScript** - Type safety throughout
- **TailwindCSS** - Styling
- **dnd-kit** (to be integrated) - Drag and drop

### Backend (✅ Implemented - Standalone Nest.js Service)
- **Nest.js + Apollo Server** - Standalone GraphQL API service
- **Independent Server** - Runs on port 4000 (separate from frontend)
- **In-Memory Store** - Data store with seed data (board-1, tiles A-F)
- **Version-Based CAS** - Conflict detection and resolution
- **Apollo Sandbox** - Interactive GraphQL IDE at `http://localhost:4000/graphql`
- **WebSocket** - ⚠️ PubSub infrastructure ready, WebSocket server pending
- **CORS Enabled** - Configured for local development

For complete backend documentation, see [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md)

## 📁 Project Structure

```
app/                          # Frontend (React Router v7)
├── components/board/          # UI components
│   ├── Board.tsx             # Main board grid
│   ├── BoardCell.tsx         # Individual grid cell (droppable)
│   ├── BoardTile.tsx         # Tile on the board
│   ├── TileExplorer.tsx      # Sidebar with available tiles
│   ├── TileItem.tsx          # Tile in the explorer (draggable)
│   └── index.ts              # Barrel exports
│
├── hooks/                    # React hooks
│   ├── useBoardDiff.ts       # Main board state management (React 19 useOptimistic)
│   ├── useHistory.ts         # Undo/redo history management
│   └── index.ts              # Barrel exports
│
├── types/                    # TypeScript types
│   ├── board.ts              # Board, Tile, Cell, Imprint types
│   ├── diff.ts               # TileDiff type for history
│   └── index.ts              # Barrel exports
│
├── utils/                    # Utility functions
│   ├── diff.ts               # Diff creation and application logic
│   └── board.ts              # Board manipulation utilities
│
├── graphql/                  # GraphQL client layer
│   ├── schema.graphql        # API contract (reference)
│   ├── client.ts             # Apollo Client setup
│   └── operations.ts         # Queries/mutations
│
├── server/                   # Frontend SSR server (Hono)
│   ├── context.ts            # Server context
│   └── index.ts              # Hono server (minimal)
│
└── routes/
    └── board.$boardId.tsx    # Board page route

api/                          # Backend API Service (Nest.js)
├── src/
│   ├── main.ts               # Nest.js entry point
│   ├── app.module.ts         # Root module
│   └── board/
│       ├── board.module.ts   # Board feature module
│       ├── board.resolver.ts # GraphQL resolvers
│       ├── board.store.ts    # In-memory data store
│       ├── board.types.ts    # TypeScript types
│       └── schema.graphql    # GraphQL schema
├── package.json
├── tsconfig.json
└── nest-cli.json
```

## 🔑 Key Concepts

### 1. Imprint Pattern (Core Architecture)

The **Imprint** is the central concept that solves tile synchronization:

```typescript
interface Imprint {
  id: string              // Imprint identifier (same as board ID)
  board: Board {          // Board with embedded tiles in cells
    cells: Cell[] {
      x, y
      tile: Tile | null   // Full tile object, not just ID
    }
  }
  pool: Tile[]            // Unplaced tiles (computed by server)
}
```

**Key architectural decisions:**
- **Single Atomic Query**: `GET_IMPRINT` returns board + pool together
- **Server Computes Pool**: Server determines which tiles belong in pool (boardId=null)
- **Client Trusts Server**: No client-side filtering or tile lookup logic
- **Eliminates Sync Bugs**: Guaranteed consistency between board and pool

See `app/hooks/useBoardDiff.ts` for implementation.

### 2. Embedded Tile Architecture

Cells contain **full Tile objects**, not just IDs:

```typescript
// NEW: Embedded tiles
interface Cell {
  x: number
  y: number
  tile: Tile | null  // Full object with all properties
}

// OLD: Reference-based (removed)
interface Cell {
  x: number
  y: number
  tileId: string | null  // Just an ID, requires lookup
}
```

**Benefits:**
- ✅ No tile lookups or filtering required
- ✅ Type-safe access to tile properties
- ✅ Simpler board rendering logic
- ✅ GraphQL query returns complete data

### 3. Diff-Based Operations with React 19

The system uses **React 19's `useOptimistic`** for instant feedback with diff-based state updates:

```typescript
interface TileDiff {
  tileId: string
  before: Partial<Tile> | null  // null = insert
  after: Partial<Tile> | null   // null = delete
  timestamp: number
  operationType: 'PLACE_TILE' | 'RESIZE_TILE' | 'REMOVE_TILE'
}
```

**Flow:**
- User action → create TileDiff
- Apply optimistic update immediately via `useOptimistic`
- Send `APPLY_DIFF` mutation to server
- On success: confirm optimistic state, add to history
- On conflict: accept server's Imprint and history
- **Undo/Redo**: Replay diffs from history (max 50 operations)

See `app/hooks/useBoardDiff.ts` and `app/utils/diff.ts` for implementation.

### 4. Version-Based Concurrency Control

Uses **Compare-And-Swap (CAS)** pattern:
- Each board has a `version` number
- Client sends `version` with `APPLY_DIFF` mutations
- Server increments version on each successful change
- If `version ≠ currentVersion` → conflict, server returns `ok: false` with latest Imprint

### 5. Real-Time Collaboration (Pending)

**Current state:** HTTP-only, no real-time updates

**Planned:** GraphQL subscriptions via WebSocket:
- PubSub infrastructure ready in Nest.js
- Need to configure WebSocket transport
- Client will subscribe to `boardUpdated(boardId)`
- Server will broadcast changes to all subscribers

See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#1-http-only-communication-no-websocket-subscriptions) for details

## 🎯 Data Model

### Imprint (Aggregate Root)
```typescript
{
  id: string              // Imprint identifier (same as board ID)
  board: Board            // Board with embedded tiles
  pool: Tile[]            // Unplaced tiles (computed by server)
}
```

**Key feature:** Single atomic unit returned by `GET_IMPRINT` query, ensuring board and pool are always in sync.

### Board
```typescript
{
  id: string
  version: number        // For optimistic locking (CAS)
  width: 4              // Fixed
  height: number        // Dynamic (min 3, expands automatically)
  cells: Cell[]         // Flat array with embedded tiles
  updatedAt: string     // ISO timestamp
  updatedBy: string     // User ID
}
```

### Cell (with Embedded Tile)
```typescript
{
  x: number          // 0-3
  y: number          // 0-infinity
  tile: Tile | null  // Full tile object (not just ID!)
}
```

**Important:** Cells contain complete Tile objects, not just IDs. This eliminates lookups and ensures type-safe access.

### Tile
```typescript
{
  id: string
  boardId: string | null     // null = in pool, non-null = on board
  position: Position | null  // null = in pool
  size: { width: 1-3, height: 1-3 }
}
```

### TileDiff (for Undo/Redo)
```typescript
{
  tileId: string
  before: Partial<Tile> | null  // null = tile didn't exist (insert)
  after: Partial<Tile> | null   // null = tile removed (delete)
  timestamp: number
  operationType: 'PLACE_TILE' | 'RESIZE_TILE' | 'REMOVE_TILE'
}
```

**Purpose:** Tracks partial state changes for history management. Server maintains last 50 diffs per board.

## 🚀 Usage

### Starting the Application

**Start both frontend and API services:**
```bash
pnpm dev
```

This runs both services concurrently:
- **Frontend**: `http://localhost:4283/` (or next available port)
- **API**: `http://localhost:4000/graphql`

**Or start services individually:**
```bash
pnpm dev:api   # API only (port 4000)
pnpm dev:web   # Frontend only
```

### Accessing the Board Page

Navigate to `http://localhost:4283/board/:boardId` to view a specific board.

### Main Hook: `useBoardDiff`

```typescript
const {
  board,                  // Current board state (with optimistic updates)
  serverBoard,            // Last confirmed server state
  pool,                   // Unplaced tiles (computed by server)
  loading,                // Initial load state
  isPending,              // Are mutations in progress?
  conflictMessage,        // Conflict notification message
  placeTile,              // (tileId, position) => Promise
  resizeTile,             // (tileId, newSize) => Promise
  undo,                   // () => void - Undo last operation
  redo,                   // () => void - Redo last undone operation
  canUndo,                // boolean - Can undo?
  canRedo,                // boolean - Can redo?
} = useBoardDiff({
  boardId,
  onConflict: (serverBoard, serverHistory) => {
    // Handle conflicts (optional callback)
  }
})
```

**Key differences from old `useBoard`:**
- Returns `pool` instead of `tiles` (server computes which tiles are available)
- Returns `undo`/`redo` functions with `canUndo`/`canRedo` flags
- `swapTiles` not yet implemented (use placeTile/resizeTile for now)
- Uses React 19's `useOptimistic` internally for instant UI updates

### Component Usage

```tsx
<Board
  board={board}
  tiles={pool}  // Pass pool (unplaced tiles) not all tiles
  onTileDrop={(tileId, x, y) => placeTile(tileId, { x, y })}
  onTileResize={(tileId, newSize) => resizeTile(tileId, newSize)}
  hasPendingOperations={isPending}
  onUndo={undo}
  onRedo={redo}
  canUndo={canUndo}
  canRedo={canRedo}
/>

<TileExplorer
  tiles={pool}  // Pool contains unplaced tiles only
  loading={loading}
/>
```

**Note:** The Board component receives `pool` (not `tiles`) because the server computes which tiles belong in the pool.

## 🔌 GraphQL Integration

### Apollo Sandbox (Interactive Testing)

The backend includes Apollo Sandbox for testing and exploring the API:

**Access:** Navigate to `http://localhost:4000/graphql` in your browser

**Features:**
- 🔍 Auto-complete for queries and mutations
- 📖 Schema documentation and introspection
- 🎨 Syntax highlighting and formatting
- 📝 Variable support
- 🧪 Query history

**Quick Test Query:**
```graphql
query GetImprint {
  imprint(id: "board-1") {
    id
    board {
      id
      version
      width
      height
      cells {
        x
        y
        tile {
          id
          size { width height }
        }
      }
    }
    pool {
      id
      size { width height }
    }
  }
}
```

### Queries

#### GET_IMPRINT (Primary Query)
```graphql
query GetImprint($id: ID!) {
  imprint(id: $id) {
    id
    board {
      id
      version
      width
      height
      cells {
        x
        y
        tile {
          id
          boardId
          position { x y }
          size { width height }
        }
      }
      updatedAt
      updatedBy
    }
    pool {
      id
      boardId
      position { x y }
      size { width height }
    }
  }
}
```

**Benefits:** Single atomic query returns board with embedded tiles + pool of unplaced tiles.

### Mutations

#### APPLY_DIFF (Primary Mutation)
```graphql
mutation ApplyDiff($input: ApplyDiffInput!) {
  applyDiff(input: $input) {
    ok
    latestVersion
    latestImprint {
      board { ... }
      pool { ... }
    }
    latestHistory {
      tileId
      before { ... }
      after { ... }
      timestamp
      operationType
    }
  }
}
```

**Usage:**
- Place tile: `before: null`, `after: { boardId, position, size }`
- Resize tile: `before: { size }`, `after: { size }`
- Remove tile: `before: { boardId, position, size }`, `after: null`

**Returns:** Latest Imprint on both success and conflict, plus history on conflict.

#### Legacy Mutations (Deprecated)
```graphql
mutation PlaceTile($input: PlaceTileInput!) {
  placeTile(input: $input) { success board { ... } conflict { ... } }
}

mutation ResizeTile($input: ResizeTileInput!) {
  resizeTile(input: $input) { success board { ... } conflict { ... } }
}
```

**Note:** These still work but `applyDiff` is preferred for consistency.

### Subscriptions (Not Yet Active)

```graphql
subscription BoardUpdated($boardId: ID!) {
  boardUpdated(boardId: $boardId) { ... }
}
```

**Status:** PubSub infrastructure ready, needs WebSocket server configuration. See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#1-http-only-communication-no-websocket-subscriptions).

## ✅ Implemented (MVP Status)

The following features are **fully implemented and working**:

### 1. Core Board Functionality
- ✅ **Imprint-based architecture** - Single atomic query for board + pool
- ✅ **Embedded tiles in cells** - No ID lookups required
- ✅ **Drag and drop** - Place tiles from TileExplorer to Board
- ✅ **Tile placement** - `placeTile` mutation with optimistic updates
- ✅ **Tile resizing** - `resizeTile` mutation (1×1 to 3×3)
- ✅ **Undo/Redo** - History management with 50-operation limit
- ✅ **Conflict detection** - Version-based CAS with server reconciliation
- ✅ **Optimistic updates** - React 19's `useOptimistic` for instant feedback

### 2. GraphQL API
- ✅ **GET_IMPRINT query** - Returns board + pool atomically
- ✅ **APPLY_DIFF mutation** - Universal diff-based mutation
- ✅ **Version-based CAS** - Prevents concurrent modification bugs
- ✅ **History tracking** - Server maintains last 50 diffs per board
- ✅ **Conflict responses** - Returns latest Imprint on conflicts

### 3. Developer Experience
- ✅ **Apollo Sandbox** - Interactive GraphQL IDE at port 4000
- ✅ **TypeScript** - Full type safety across frontend and backend
- ✅ **Hot reload** - Frontend HMR working (backend has Nest.js watch mode)
- ✅ **Seed data** - Demo board with 6 tiles ready to use

## ⚠️ Not Yet Implemented

The following features are **planned but not implemented**:

### 1. Advanced Drag and Drop
- **Custom collision detection** for multi-cell tiles
- **Dragging tiles between board cells** (repositioning)
- **Tile swapping via drag and drop** with hotkey detection
- Multi-tile swap detection (e.g., 1×2 ↔ 1×1 + 1×1)

### 2. Swap Tile Mutation
- **Backend resolver**: Currently throws "Not implemented" error
- **Without maintaining size**: Tiles adopt each other's sizes
- **With maintaining size**: Tiles keep sizes, need matching area
- See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#3-swaptiles-not-implemented) for details

### 3. WebSocket Subscriptions (Real-Time Collaboration)
- **Current state**: HTTP-only, no real-time updates
- **PubSub infrastructure**: ✅ Ready in Nest.js
- **WebSocket server**: Need to configure WebSocket transport in Nest.js
- **Client subscription**: Code ready, just needs WebSocket endpoint
- See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#1-http-only-communication-no-websocket-subscriptions) for details

### 4. Advanced Features (Future)
- User presence indicators
- Cursor tracking for collaborators
- Board history/audit log beyond 50 operations
- Database persistence (currently in-memory store)
- Multi-board support with board list view

## 🧪 Testing

Currently no automated tests are written. Manual testing has been performed:

✅ **Manually tested:**
- Board loading and rendering
- Tile placement via drag and drop
- Tile resizing
- Undo/redo operations
- Conflict detection and resolution
- Optimistic UI updates

**Recommended test structure:**
```
tests/
├── board.test.tsx           # Board component tests
├── useBoardDiff.test.ts     # Hook logic tests (diff-based)
├── useHistory.test.ts       # History management tests
├── diff.test.ts             # Diff engine tests
└── utils/
    └── board.test.ts        # Utility function tests
```

**Test priorities:**
1. Diff engine (`app/utils/diff.ts`) - Core logic for applying diffs
2. History management (`app/hooks/useHistory.ts`) - Undo/redo logic
3. `useBoardDiff` hook - Integration tests with mocked GraphQL
4. Board component - UI interaction tests

## 🐛 Known Limitations

### MVP Constraints

1. **HTTP-Only Communication**
   - No real-time collaboration via WebSocket
   - Users don't see other users' changes until they perform an action
   - Mitigation: PubSub infrastructure ready, just needs WebSocket transport

2. **History Limited to 50 Operations**
   - Undo/redo limited to last 50 operations per board
   - Older history is discarded
   - Rationale: Memory efficiency for in-memory storage

3. **Basic Drag-and-Drop Only**
   - Can only place tiles from TileExplorer to Board
   - Cannot reposition tiles on board via drag
   - Cannot swap tiles via drag and drop
   - Workaround: Remove and re-place tiles manually

4. **Swap Tiles Not Implemented**
   - Backend `swapTiles` mutation throws "Not implemented" error
   - Feature exists in design but not coded yet

5. **In-Memory Storage Only**
   - Data lost on server restart
   - Demo/development only, not production-ready
   - Mitigation: Seed data re-initializes on startup

### Technical Limitations

6. **No Automated Tests**
   - Manual testing only
   - Risk of regressions during refactoring

7. **Embedded Tiles Increase Query Size**
   - GET_IMPRINT returns full Tile objects in cells
   - Larger response size vs ID references
   - Acceptable tradeoff: Eliminates lookups, simplifies client code

8. **CSRF Protection Disabled**
   - Development only, vulnerable to CSRF attacks
   - Must enable for production with origin allowlist

9. **Fixed Board Width (4 columns)**
   - Height is dynamic, but width is hardcoded to 4
   - Design decision: Simplifies tile placement logic

## 📚 Next Steps

### ✅ Completed (MVP)

1. **Frontend Integration** ✅
   - ✅ Dev server running: `pnpm dev`
   - ✅ Board loading and rendering working
   - ✅ Tile placement via drag-and-drop working
   - ✅ Optimistic updates with React 19 working
   - ✅ Conflict detection and resolution working
   - ✅ Undo/redo functionality working

### Immediate Priorities (Post-MVP)

1. **WebSocket Subscriptions** 🔄
   - Configure WebSocket transport in Nest.js GraphQL module
   - Enable subscription endpoint in Apollo Server
   - Uncomment client-side subscription code
   - Test real-time updates with multiple browser tabs
   - **Impact**: Real-time collaboration

2. **Swap Tiles Implementation** 🔄
   - Implement backend `swapTiles` mutation (currently throws error)
   - Add swap without size maintain (tiles adopt each other's sizes)
   - Add swap with size maintain (area matching required)
   - Implement drag-and-drop tile swapping on board
   - Add hotkey detection for swap mode switching
   - See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#3-swaptiles-not-implemented)
   - **Impact**: Users can swap tiles instead of remove + re-place

3. **Advanced Drag-and-Drop** 🔄
   - Implement repositioning tiles on the board (drag to new position)
   - Add custom collision detection for multi-cell tiles
   - Improve drag overlay visuals
   - **Impact**: Better UX for tile management

### Future Enhancements

4. **Automated Testing** 📝
   - Write unit tests for diff engine (`app/utils/diff.ts`)
   - Write tests for history management (`app/hooks/useHistory.ts`)
   - Write integration tests for `useBoardDiff` hook
   - Add E2E tests with Playwright for drag-and-drop
   - **Impact**: Prevent regressions, safer refactoring

5. **Database Persistence** 💾
   - Choose database (PostgreSQL recommended)
   - Create schema/migrations for boards, tiles, history
   - Replace in-memory store with database queries
   - Add connection pooling and caching (Redis)
   - **Impact**: Production-ready, data survives restarts

6. **Performance Optimizations** ⚡
   - Paginate history (currently loads all 50 diffs)
   - Add GraphQL query batching
   - Optimize bundle size (code splitting)
   - Add service worker for offline support
   - **Impact**: Faster load times, better UX

## 🤝 Contributing

When extending this system:

1. **Maintain Type Safety** - All operations should be fully typed
   - Use TypeScript interfaces from `app/types/board.ts` and `app/types/diff.ts`
   - Never use `any` unless absolutely necessary

2. **Follow Diff-Based Pattern** - All state changes should be diffs
   - Create diffs with `createPlaceTileDiff()`, `createResizeTileDiff()`, etc.
   - Apply diffs with `applyDiff()` from `app/utils/diff.ts`
   - Always include `before` and `after` states for undo/redo

3. **Use React 19's useOptimistic** - For instant feedback
   - Optimistic updates should be applied immediately via `useOptimistic`
   - Server confirmation updates the confirmed state
   - Conflicts trigger state reset to server's Imprint

4. **Handle Conflicts Gracefully** - Always show user what happened
   - On conflict, accept server's Imprint (source of truth)
   - Display clear conflict messages to users
   - Never silently discard user's changes

5. **Trust Server Computations** - Don't duplicate logic
   - Server computes pool (tiles with boardId=null)
   - Client trusts server's Imprint (board + pool)
   - No client-side tile filtering or lookups

6. **Keep Components Pure** - Business logic in hooks, not components
   - All board logic should be in `useBoardDiff` hook
   - Components only handle UI rendering and event handling
   - Use hooks for state management

7. **Document Complex Algorithms** - Especially spatial logic
   - Comment tile placement validation
   - Explain collision detection
   - Document swap algorithms when implemented

## 📖 References

### Frontend Technologies
- [React 19 - useOptimistic Hook](https://react.dev/reference/react/useOptimistic)
- [React Router v7 Documentation](https://reactrouter.com/)
- [dnd-kit Documentation](https://docs.dndkit.com/)
- [Apollo Client - Optimistic UI](https://www.apollographql.com/docs/react/performance/optimistic-ui/)
- [GraphQL Subscriptions](https://www.apollographql.com/docs/react/data/subscriptions/)

### Backend Technologies
- [Nest.js Documentation](https://docs.nestjs.com/)
- [Apollo Server Documentation](https://www.apollographql.com/docs/apollo-server/)
- [GraphQL Schema Design](https://www.apollographql.com/docs/apollo-server/schema/schema/)

### Architecture Patterns
- [Compare-And-Swap (CAS)](https://en.wikipedia.org/wiki/Compare-and-swap)
- [Optimistic Concurrency Control](https://en.wikipedia.org/wiki/Optimistic_concurrency_control)
- [Aggregate Pattern (DDD)](https://martinfowler.com/bliki/DDD_Aggregate.html)
