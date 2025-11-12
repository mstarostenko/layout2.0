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
  tileId: string | null;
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
