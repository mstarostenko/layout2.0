/**
 * TypeScript types for the Board system
 * Uses Stable Row IDs for dynamic row insertion/deletion
 */

/**
 * Represents a single row in the board
 * Each row has a stable ID that doesn't change when other rows are inserted/deleted
 */
export interface Row {
  id: string;          // Unique identifier (UUID)
  order: number;       // Numeric order for sorting (can be fractional: 0, 1, 1.5, 2...)
  createdAt: string;   // ISO timestamp
}

/**
 * Position on the board grid using stable row IDs
 */
export interface Position {
  x: number;      // 0-3 (board is always 4 cells wide)
  rowId: string;  // ID of the row (stable reference)
}

export interface Dimensions {
  width: 1 | 2 | 3;
  height: 1 | 2 | 3;
}

/**
 * Cell in the board grid
 * References row by stable ID instead of numeric y-coordinate
 */
export interface Cell {
  x: number;      // 0-3
  rowId: string;  // References Row.id
  tile: Tile | null;
}

/**
 * Board state with stable row IDs
 * Height is computed as rows.length
 */
export interface Board {
  id: string;
  version: number;
  width: 4;
  rows: Row[];    // Array of rows with stable IDs (height = rows.length)
  cells: Cell[];
  updatedAt: string;
  updatedBy: string;
}

export interface Tile {
  id: string;
  boardId: string | null;
  position: Position | null;
  size: Dimensions;
}

export interface ConflictInfo {
  expectedVersion: number;
  actualVersion: number;
  conflictingOperation?: string;
  updatedBy?: string;
}

export interface BoardOperationResult {
  success: boolean;
  board?: Board;
  conflict?: ConflictInfo;
  appliedVersion: number;
}

export type OperationType = 'PLACE_TILE' | 'RESIZE_TILE' | 'REMOVE_TILE' | 'SWAP_TILES' | 'INSERT_ROW' | 'REMOVE_ROW' | 'REORDER_ROW';

export interface TileDiff {
  tileId: string;
  before: Partial<Tile> | null; // null for insert operations
  after: Partial<Tile> | null;  // null for delete operations
  operationType: 'PLACE_TILE' | 'RESIZE_TILE' | 'REMOVE_TILE' | 'SWAP_TILES';
}

export interface RowDiff {
  rowId: string;
  before: { order: number } | null; // null for insert operations
  after: { order: number } | null;  // null for delete operations
  operationType: 'INSERT_ROW' | 'REMOVE_ROW' | 'REORDER_ROW';
}

export type Diff = TileDiff | RowDiff;

export interface Imprint {
  id: string;
  board: Board;
  pool: Tile[];
}

export interface DiffMutationResponse {
  ok: boolean;
  latestVersion?: number;
  latestImprint?: Imprint;
  latestHistory?: Diff[];
}
