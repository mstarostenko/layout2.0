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

export type OperationType = 'PLACE_TILE' | 'RESIZE_TILE' | 'REMOVE_TILE' | 'SWAP_TILES' | 'INSERT_ROW' | 'REMOVE_ROW';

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
  operationType: 'INSERT_ROW' | 'REMOVE_ROW';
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

// ============================================================================
// NEW TYPES FOR BATCH DIFF ARCHITECTURE (Phase 1: Backward compatible)
// ============================================================================

/**
 * TileAreaSize enum - compact representation of tile dimensions
 * Replaces separate width/height with single enum value
 */
export enum TileAreaSize {
  w1h1 = 'w1h1', // 1x1
  w1h2 = 'w1h2', // 1x2
  w1h3 = 'w1h3', // 1x3
  w2h1 = 'w2h1', // 2x1
  w2h2 = 'w2h2', // 2x2
  w2h3 = 'w2h3', // 2x3
  w3h1 = 'w3h1', // 3x1
  w3h2 = 'w3h2', // 3x2
  w3h3 = 'w3h3', // 3x3
}

/**
 * CellPosition - explicit position type
 * Replaces inline x/rowId in Cell
 */
export interface CellPosition {
  x: number; // 0-3
  rowId: string;
}

/**
 * TileArea - placement entity (position + size + tile reference)
 * Separates placement concerns from tile data
 */
export interface TileArea {
  position: CellPosition;
  size: TileAreaSize;
  tile: Tile;
}

/**
 * DiffSource - indicates the source of a diff operation
 * USER operations go to history, UNDO/REDO do not
 */
export enum DiffSource {
  USER = 'USER',   // User-initiated action (goes to history)
  UNDO = 'UNDO',   // Undo operation (does NOT go to history)
  REDO = 'REDO',   // Redo operation (does NOT go to history)
}

// ============================================================================
// Area (TileArea placement) types
// ============================================================================

export interface AreaState {
  position: CellPosition;
  size: TileAreaSize;
}

export interface AreaChange {
  tileId: string;
  before: AreaState | null; // null for PLACE operation
  after: AreaState | null;  // null for REMOVE operation
}

export interface AreaMeta {
  operationType: 'PLACE_TILE' | 'RESIZE_TILE' | 'REMOVE_TILE' | 'SWAP_TILE';
  source: DiffSource;
}

export interface AreaDiff {
  diff: AreaChange[];
  meta: AreaMeta;
}

// ============================================================================
// Row types (batch support)
// ============================================================================

export interface RowState {
  order: number;
}

export interface RowChange {
  rowId: string;
  before: RowState | null; // null for INSERT operation
  after: RowState | null;  // null for REMOVE operation
}

export interface RowMeta {
  operationType: 'INSERT_ROW' | 'REMOVE_ROW';
  source: DiffSource;
}

export interface RowDiffBatch {
  diff: RowChange[];
  meta: RowMeta;
}

// ============================================================================
// Section types
// ============================================================================

export interface SectionState {
  order: number;
  title?: string;
  media?: string;
}

export interface SectionChange {
  sectionId: string;
  before: SectionState | null; // null for INSERT operation
  after: SectionState | null;  // null for REMOVE operation
}

export interface SectionMeta {
  operationType: 'INSERT_SECTION' | 'REMOVE_SECTION';
  source: DiffSource;
}

export interface SectionDiff {
  diff: SectionChange[];
  meta: SectionMeta;
}

// ============================================================================
// BoardSection polymorphism
// ============================================================================

export interface Slide {
  __typename: 'Slide';
  id: string;
  order: number;
  rows: Row[];
  cells: Cell[];
}

export interface Page {
  __typename: 'Page';
  id: string;
  order: number;
  rows: Row[];
  cells: Cell[];
  title: string;
}

export interface Section {
  __typename: 'Section';
  id: string;
  order: number;
  rows: Row[];
  cells: Cell[];
  title: string;
  media?: string;
}

export type BoardSection = Slide | Page | Section;

// ============================================================================
// Problems-based response (replaces ok/errors)
// ============================================================================

export interface Problem {
  message: string; // User-facing message
}

export interface ApplyBoardChangesProblem extends Problem {
  message: string;
  latestImprint: Imprint;
}

export interface ApplyBoardChangesResponse {
  data: Imprint;                         // Always return data
  problems: ApplyBoardChangesProblem[];  // Business-context problems
}

// ============================================================================
// History union
// ============================================================================

export interface AreaChangeHistory {
  __typename: 'AreaChange';
  diff: AreaChange[];
  meta: AreaMeta;
}

export interface RowChangeHistory {
  __typename: 'RowChange';
  diff: RowChange[];
  meta: RowMeta;
}

export interface SectionChangeHistory {
  __typename: 'SectionChange';
  diff: SectionChange[];
  meta: SectionMeta;
}

export type BoardChange = AreaChangeHistory | RowChangeHistory | SectionChangeHistory;

// ============================================================================
// Helper type guards
// ============================================================================

export function isAreaDiff(diff: any): diff is AreaDiff {
  return diff && 'meta' in diff && 'operationType' in diff.meta &&
    ['PLACE_TILE', 'RESIZE_TILE', 'REMOVE_TILE', 'SWAP_TILE'].includes(diff.meta.operationType);
}

export function isRowDiffBatch(diff: any): diff is RowDiffBatch {
  return diff && 'meta' in diff && 'operationType' in diff.meta &&
    ['INSERT_ROW', 'REMOVE_ROW'].includes(diff.meta.operationType);
}

export function isSectionDiff(diff: any): diff is SectionDiff {
  return diff && 'meta' in diff && 'operationType' in diff.meta &&
    ['INSERT_SECTION', 'REMOVE_SECTION'].includes(diff.meta.operationType);
}

// ============================================================================
// Conversion helpers
// ============================================================================

/**
 * Convert old Dimensions to new TileAreaSize enum
 */
export function dimensionsToSize(dimensions: Dimensions): TileAreaSize {
  return `w${dimensions.width}h${dimensions.height}` as TileAreaSize;
}

/**
 * Convert new TileAreaSize enum to old Dimensions
 */
export function sizeToWidthHeight(size: TileAreaSize): { width: 1 | 2 | 3; height: 1 | 2 | 3 } {
  const match = size.match(/w(\d)h(\d)/);
  if (!match) {
    throw new Error(`Invalid TileAreaSize: ${size}`);
  }
  return {
    width: parseInt(match[1]) as 1 | 2 | 3,
    height: parseInt(match[2]) as 1 | 2 | 3,
  };
}
