/**
 * TypeScript types for the Board system
 */

export interface Position {
  x: number;
  y: number;
}

export interface Dimensions {
  width: 1 | 2 | 3;
  height: 1 | 2 | 3;
}

export interface Cell {
  x: number;
  y: number;
  tile: Tile | null;
}

export interface Board {
  id: string;
  version: number;
  width: 4;
  height: number;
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

export type OperationType = 'PLACE_TILE' | 'RESIZE_TILE' | 'REMOVE_TILE' | 'SWAP_TILES';

export interface TileDiff {
  tileId: string;
  before: Partial<Tile> | null; // null for insert operations
  after: Partial<Tile> | null;  // null for delete operations
  timestamp: number;
  operationType: OperationType;
}

export interface Imprint {
  id: string;
  board: Board;
  pool: Tile[];
}

export interface DiffMutationResponse {
  ok: boolean;
  latestVersion?: number;
  latestImprint?: Imprint;
  latestHistory?: TileDiff[];
}
