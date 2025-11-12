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

### 1. Drag and Drop (✅ Partially Implemented)
- **Library**: dnd-kit ✅ Installed
- **Basic functionality**: ✅ Implemented
  - `DndContext` wrapper ✅
  - `useDraggable` for tiles ✅
  - `useDroppable` for cells ✅
  - Drag overlay for visual feedback ✅
  - Basic tile placement from TileExplorer to Board ✅
- **Advanced features**: ⚠️ Not yet implemented
  - Custom collision detection for multi-cell tiles
  - Dragging tiles between board cells (repositioning)
  - Tile swapping via drag and drop

### 2. Swap Tile Implementation
- **Backend resolver**: Currently throws "Not implemented" error
- **Without maintaining size**: Tiles adopt each other's sizes
- **With maintaining size**: Tiles keep sizes, need matching area
- **Hotkey detection**: Hold key while dragging to switch modes
- See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#2-swaptiles-not-implemented) for details

### 3. WebSocket Subscriptions
- **PubSub infrastructure**: ✅ Ready in Nest.js
- **WebSocket server**: Need to configure WebSocket transport in Nest.js
- **Client subscription**: Commented out, ready to enable
- See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#websocket-subscriptions) for details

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

1. **Basic drag-and-drop only** - Advanced features (repositioning, swapping) not implemented
2. **Swap tiles not implemented** - Backend resolver throws error
3. **WebSocket subscriptions pending** - PubSub ready, need WebSocket server
4. **No persistence** - Board state is in-memory only (lost on restart)
5. **Cell size is hardcoded** - 100px × 100px cells
6. **No hot-reload for API** - Must manually restart API service for code changes (Nest.js watch mode enabled)
7. **CSRF protection disabled** - Development only, must enable for production

## 📚 Next Steps

### Immediate Priority

1. **Frontend Integration Testing** ⚡
   - ✅ Start dev server: `pnpm dev`
   - ✅ Navigate to `http://localhost:4283/board/board-1` in browser
   - Test board loading and rendering with live API
   - Test placing tiles via drag-and-drop
   - Verify optimistic updates work correctly
   - Test conflict detection and rollback

2. **Advanced Drag-and-Drop Features**
   - ✅ Basic tile placement from TileExplorer ✅
   - Implement repositioning tiles on the board
   - Implement tile swapping via drag-and-drop
   - Add custom collision detection for multi-cell tiles
   - Add hotkey detection for swap mode switching

3. **WebSocket Subscriptions**
   - Configure WebSocket transport in Nest.js
   - Enable GraphQL subscriptions over WebSocket
   - Enable client-side subscription code
   - Test real-time collaboration with multiple browser tabs

4. **Complete Swap Implementation**
   - Implement swap without size maintain
   - Implement swap with size maintain (area matching)
   - Add hotkey detection for mode switching
   - See [BACKEND_IMPLEMENTATION.md](./BACKEND_IMPLEMENTATION.md#swap-tiles-implementation)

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
