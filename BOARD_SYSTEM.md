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

### Backend (✅ Implemented)
- **Apollo Server** - GraphQL API with queries, mutations, and subscriptions
- **In-Memory Store** - Data store with seed data (board-1, tiles A-F)
- **Version-Based CAS** - Conflict detection and resolution
- **Apollo Sandbox** - Interactive GraphQL IDE at `/graphql`
- **WebSocket** - ⚠️ PubSub infrastructure ready, WebSocket server pending

For complete backend documentation, see [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md)

## 📁 Project Structure

```
app/
├── components/board/          # UI components
│   ├── Board.tsx             # Main board grid
│   ├── BoardCell.tsx         # Individual grid cell
│   ├── BoardTile.tsx         # Tile on the board
│   ├── TileExplorer.tsx      # Sidebar with available tiles
│   ├── TileItem.tsx          # Tile in the explorer
│   └── index.ts              # Barrel exports
│
├── hooks/                    # React hooks
│   ├── useBoard.ts           # Main board state management
│   ├── useOptimisticUpdates.ts # Conflict resolution
│   └── index.ts              # Barrel exports
│
├── types/                    # TypeScript types
│   ├── board.ts              # Board, Tile, Cell types
│   ├── operations.ts         # Operation types
│   └── index.ts              # Barrel exports
│
├── utils/                    # Utility functions
│   └── board.ts              # Board manipulation utilities
│
├── graphql/                  # GraphQL layer (Client & Schema)
│   ├── schema.graphql        # API contract
│   ├── client.ts             # Apollo Client setup
│   └── operations.ts         # Queries/mutations
│
├── server/                   # Backend (NEW!)
│   ├── graphql/
│   │   ├── apollo.ts         # Apollo Server setup
│   │   ├── resolvers.ts      # GraphQL resolvers
│   │   └── store.ts          # In-memory data store
│   └── index.ts              # Hono server with GraphQL endpoint
│
└── routes/
    └── board.$boardId.tsx    # Board page route
```

## 🔑 Key Concepts

### 1. Optimistic Updates

The system uses **optimistic updates** to provide instant feedback:
- User action → immediate UI update
- Send request to server
- On success: confirm optimistic state
- On conflict: rollback to server state
- On out-of-order response: ignore stale responses

See `app/hooks/useOptimisticUpdates.ts` for implementation.

### 2. Version-Based Concurrency Control

Uses **Compare-And-Swap (CAS)** pattern:
- Each board has a `version` number
- Client sends `expectedVersion` with mutations
- Server increments version on each change
- If `expectedVersion ≠ currentVersion` → conflict

### 3. Operation Queue

Tracks pending operations with sequence numbers:
```typescript
{
  id: "uuid",           // clientRequestId
  sequence: 1,          // Order of operations
  type: "PLACE_TILE",   // Operation type
  status: "PENDING",    // PENDING | CONFIRMED | FAILED
  timestamp: 123456789
}
```

This prevents out-of-order responses from corrupting state.

### 4. Real-Time Collaboration

Uses GraphQL subscriptions via WebSocket:
- Client subscribes to `boardUpdated(boardId)`
- Server broadcasts changes to all subscribers
- Client merges updates with optimistic state

## 🎯 Data Model

### Board
```typescript
{
  id: string
  version: number        // For optimistic locking
  width: 4              // Fixed
  height: number        // Dynamic (min 3)
  cells: Cell[]         // Flat array
  updatedAt: string     // ISO timestamp
  updatedBy: string     // User ID
}
```

### Tile
```typescript
{
  id: string
  boardId: string | null     // null = in TileExplorer
  position: Position | null  // null = in TileExplorer
  size: { width: 1-3, height: 1-3 }
}
```

### Cell
```typescript
{
  x: number          // 0-3
  y: number          // 0-infinity
  tileId: string | null  // null = empty
}
```

## 🚀 Usage

### Accessing the Board Page

Navigate to `/board/:boardId` to view a specific board.

### Main Hook: `useBoard`

```typescript
const {
  board,                  // Current board state (optimistic)
  serverBoard,            // Last confirmed server state
  tiles,                  // All tiles (on board + in explorer)
  loading,                // Initial load state
  hasPendingOperations,   // Are updates syncing?
  conflictMessage,        // Conflict notification
  placeTile,              // (tileId, position) => Promise
  resizeTile,             // (tileId, newSize) => Promise
  swapTiles,              // (source, target, maintain) => Promise
} = useBoard({ boardId })
```

### Component Usage

```tsx
<Board
  board={board}
  tiles={tiles}
  onTileDrop={(tileId, x, y) => placeTile(tileId, { x, y })}
  onTileResize={(tileId, newSize) => resizeTile(tileId, newSize)}
  hasPendingOperations={hasPending}
/>
```

## 🔌 GraphQL Integration

### Apollo Sandbox (Interactive Testing)

The backend includes an embedded Apollo Sandbox for testing and exploring the API:

**Access:** Navigate to `http://localhost:4280/graphql` (or next available port) in your browser

**Features:**
- 🔍 Auto-complete for queries and mutations
- 📖 Schema documentation and introspection
- 🎨 Syntax highlighting and formatting
- 📝 Variable support
- 🧪 Query history

**Quick Test Query:**
```graphql
query GetBoard {
  board(id: "board-1") {
    id
    version
    width
    height
    cells {
      x
      y
      tileId
    }
  }
}
```

### Queries
```graphql
query GetBoard($id: ID!) {
  board(id: $id) { ... }
}

query GetAvailableTiles($boardId: ID!) {
  availableTiles(boardId: $boardId) { ... }
}
```

### Mutations
```graphql
mutation PlaceTile($input: PlaceTileInput!) {
  placeTile(input: $input) {
    success
    board { ... }
    conflict { ... }
    appliedVersion
  }
}
```

### Subscriptions
```graphql
subscription BoardUpdated($boardId: ID!) {
  boardUpdated(boardId: $boardId) { ... }
}
```

## ⚠️ Not Yet Implemented

The following features are **planned but not implemented**:

### 1. Drag and Drop
- **Library**: dnd-kit
- **Components needed**:
  - `DndContext` wrapper
  - `Draggable` for tiles
  - `Droppable` for cells
  - Custom collision detection for multi-cell tiles
  - Drag overlay for visual feedback

### 2. Swap Tile Implementation
- **Backend resolver**: Currently throws "Not implemented" error
- **Without maintaining size**: Tiles adopt each other's sizes
- **With maintaining size**: Tiles keep sizes, need matching area
- **Hotkey detection**: Hold key while dragging to switch modes
- See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#2-swaptiles-not-implemented) for details

### 3. WebSocket Subscriptions
- **PubSub infrastructure**: ✅ Ready
- **WebSocket server**: Need to add `ws` library to Hono
- **Client subscription**: Commented out, ready to enable
- See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#1-no-websocket-subscriptions-yet) for details

### 4. Advanced Features
- Multi-tile swap detection (e.g., 1×2 ↔ 1×1 + 1×1)
- Undo/redo operations
- Board history/audit log
- User presence indicators
- Cursor tracking for collaborators
- Database persistence (currently in-memory store)

## 🧪 Testing

Currently no tests are written. Recommended test structure:

```
tests/
├── board.test.tsx           # Board component tests
├── useBoard.test.ts         # Hook logic tests
├── optimistic.test.ts       # Optimistic update tests
└── utils/
    └── board.test.ts        # Utility function tests
```

## 🐛 Known Limitations

1. **No drag-and-drop yet** - UI is click-based for now
2. **Swap tiles not implemented** - Backend resolver throws error
3. **WebSocket subscriptions pending** - PubSub ready, need WebSocket server
4. **No persistence** - Board state is in-memory only (lost on restart)
5. **Cell size is hardcoded** - 100px × 100px cells
6. **Frontend not fully integrated** - UI components ready, needs testing with live backend

## 📚 Next Steps

### Immediate Priority

1. **Frontend Integration Testing** ⚡
   - Start dev server: `pnpm dev`
   - Navigate to `/board/board-1` in browser
   - Test board loading and rendering
   - Test placing tiles via UI
   - Verify optimistic updates work correctly
   - Test conflict detection and rollback

2. **Drag-and-Drop Integration**
   - Install and configure dnd-kit
   - Wrap components with DndContext
   - Implement custom collision detection for multi-cell tiles
   - Add drag preview/overlay
   - Connect to `placeTile` mutation

3. **WebSocket Subscriptions**
   - Install `ws` and `@types/ws`
   - Add WebSocket server to Hono
   - Enable client-side subscription code
   - Test real-time collaboration with multiple browser tabs

4. **Complete Swap Implementation**
   - Implement swap without size maintain
   - Implement swap with size maintain (area matching)
   - Add hotkey detection for mode switching
   - See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#3-complete-swaptiles-implementation)

### Future Enhancements

5. **Database Persistence**
   - Choose database (PostgreSQL recommended)
   - Create schema/migrations
   - Replace in-memory store with DB queries

6. **Polish & Testing**
   - Write unit tests for utilities
   - Write integration tests for hooks
   - Add E2E tests with Playwright
   - Improve error handling and loading states

## 🤝 Contributing

When extending this system:

1. **Maintain type safety** - All operations should be typed
2. **Follow optimistic update pattern** - Queue → Apply → Confirm/Rollback
3. **Handle conflicts gracefully** - Always show user what happened
4. **Keep components pure** - Business logic in hooks, not components
5. **Document complex algorithms** - Especially spatial logic

## 📖 References

- [dnd-kit Documentation](https://docs.dndkit.com/)
- [Apollo Client Optimistic UI](https://www.apollographql.com/docs/react/performance/optimistic-ui/)
- [React Router v7 Docs](https://reactrouter.com/)
- [GraphQL Subscriptions](https://www.apollographql.com/docs/react/data/subscriptions/)
