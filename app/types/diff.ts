import type { Tile, Board, Imprint, Row } from "./board"

/**
 * Supported operation types for tile and row modifications
 */
export type OperationType =
	| "PLACE_TILE"
	| "RESIZE_TILE"
	| "REMOVE_TILE"
	| "SWAP_TILES"
	| "INSERT_ROW"
	| "REMOVE_ROW"

/**
 * Represents a single change to a tile
 * Uses partial state to minimize memory footprint
 *
 * @property tileId - ID of the tile being modified
 * @property before - State before the operation (null for insert operations)
 * @property after - State after the operation (null for delete operations)
 * @property operationType - Type of operation performed
 */
export interface TileDiff {
	tileId: string
	before: Partial<Tile> | null // null indicates insert operation
	after: Partial<Tile> | null // null indicates delete operation
	operationType: "PLACE_TILE" | "RESIZE_TILE" | "REMOVE_TILE" | "SWAP_TILE"
}

/**
 * Represents a single change to a row
 * Used for INSERT_ROW and REMOVE_ROW operations
 *
 * @property rowId - ID of the row being modified
 * @property before - Row state before the operation (null for insert, contains order for delete)
 * @property after - Row state after the operation (null for delete, contains order for insert)
 * @property operationType - Type of row operation performed
 */
export interface RowDiff {
	rowId: string
	before: { order: number } | null // null for INSERT_ROW
	after: { order: number } | null // null for REMOVE_ROW
	operationType: "INSERT_ROW" | "REMOVE_ROW"
}

/**
 * Union type for all possible diff operations
 */
export type Diff = TileDiff | RowDiff

/**
 * History state for undo/redo functionality
 *
 * @property past - Stack of applied diffs (max 50 operations)
 * @property future - Stack of undone diffs for redo (cleared on new operation)
 * @property present - Current computed board state
 */
export interface HistoryState {
	past: Diff[] // Max 50 operations to prevent memory issues (TileDiff or RowDiff)
	future: Diff[] // Cleared when new operation is added
	present: Board
}

/**
 * Request payload for applying a diff to the server
 *
 * @property boardId - ID of the board to modify
 * @property version - Expected version for optimistic concurrency control
 * @property diff - The diff to apply (TileDiff or RowDiff)
 */
export interface DiffMutationRequest {
	boardId: string
	version: number
	diff: Diff
}

/**
 * Server response after attempting to apply a diff
 *
 * @property ok - Whether the operation succeeded
 * @property latestVersion - Current version on server (present on success)
 * @property latestState - Full board state (present on conflict)
 * @property latestHistory - History stack (present on conflict)
 */
export interface DiffMutationResponse {
	ok: boolean
	latestVersion?: number
	latestState?: Board
	latestHistory?: Diff[]
}

/**
 * Input for applyDiff GraphQL mutation (BFF pattern)
 *
 * This matches the API GraphQL schema for applying diffs to imprints.
 * Used by BFF action to communicate with GraphQL API.
 *
 * @property imprintId - ID of the imprint (board) to modify
 * @property version - Expected version for optimistic concurrency control
 * @property diff - The diff to apply (TileDiff or RowDiff)
 */
export interface ApplyDiffInput {
	imprintId: string
	version: number
	diff: Diff
}

/**
 * Response from applyDiff GraphQL mutation (BFF pattern)
 *
 * This matches the API GraphQL response for diff mutations.
 * Returned by BFF action to the client hook.
 *
 * @property ok - Whether the operation succeeded
 * @property latestVersion - Current version on server
 * @property latestImprint - Full imprint state (board + pool), present on conflict or success
 * @property latestHistory - History stack, present on conflict
 */
export interface ApplyDiffResponse {
	ok: boolean
	latestVersion?: number
	latestImprint?: Imprint
	latestHistory?: Diff[]
}

// ============================================================================
// NEW TYPES FOR BATCH DIFF ARCHITECTURE (Phase 1: Backward compatible)
// ============================================================================

/**
 * TileAreaSize enum - compact representation of tile dimensions
 * Replaces separate width/height with single enum value
 */
export enum TileAreaSize {
	w1h1 = "w1h1", // 1x1
	w1h2 = "w1h2", // 1x2
	w1h3 = "w1h3", // 1x3
	w2h1 = "w2h1", // 2x1
	w2h2 = "w2h2", // 2x2
	w2h3 = "w2h3", // 2x3
	w3h1 = "w3h1", // 3x1
	w3h2 = "w3h2", // 3x2
	w3h3 = "w3h3", // 3x3
}

/**
 * DiffSource - indicates the source of a diff operation
 * USER operations go to history, UNDO/REDO do not
 */
export enum DiffSource {
	USER = "USER", // User-initiated action (goes to history)
	UNDO = "UNDO", // Undo operation (does NOT go to history)
	REDO = "REDO", // Redo operation (does NOT go to history)
}

/**
 * CellPosition - explicit position type
 * Replaces inline x/rowId in Cell
 */
export interface CellPosition {
	x: number // 0-3
	rowId: string
}

// ============================================================================
// Area (TileArea placement) types
// ============================================================================

export interface AreaState {
	position: CellPosition
	size: TileAreaSize
}

export interface AreaChangeItem {
	tileId: string
	before: AreaState | null // null for PLACE operation
	after: AreaState | null // null for REMOVE operation
}

export interface AreaMeta {
	operationType: "PLACE_TILE" | "RESIZE_TILE" | "REMOVE_TILE" | "SWAP_TILE"
	source: DiffSource
}

export interface AreaChange {
	diff: AreaChangeItem[]
	meta: AreaMeta
}

// ============================================================================
// Row types (batch support)
// ============================================================================

export interface RowState {
	order: number
}

export interface RowChangeItem {
	rowId: string
	before: RowState | null // null for INSERT operation
	after: RowState | null // null for REMOVE operation
}

export interface RowMeta {
	operationType: "INSERT_ROW" | "REMOVE_ROW"
	source: DiffSource
}

export interface RowChange {
	diff: RowChangeItem[]
	meta: RowMeta
}

// ============================================================================
// Section types
// ============================================================================

export interface SectionState {
	order: number
	title?: string
	media?: string
}

export interface SectionChangeItem {
	sectionId: string
	before: SectionState | null // null for INSERT operation
	after: SectionState | null // null for REMOVE operation
}

export interface SectionMeta {
	operationType: "INSERT_SECTION" | "REMOVE_SECTION"
	source: DiffSource
}

export interface SectionChange {
	diff: SectionChangeItem[]
	meta: SectionMeta
}

// ============================================================================
// Problems-based response (replaces ok/errors)
// ============================================================================

export interface Problem {
	message: string // User-facing message
}

export interface ApplyBoardChangesProblem extends Problem {
	message: string
	latestImprint: Imprint
}

export interface ApplyBoardChangesResponse {
	data: Imprint // Always return data
	problems: ApplyBoardChangesProblem[] // Business-context problems
}

// ============================================================================
// History union
// ============================================================================

export interface AreaChangeHistory {
	__typename: "AreaChange"
	diff: AreaChangeItem[]
	meta: AreaMeta
}

export interface RowChangeHistory {
	__typename: "RowChange"
	diff: RowChangeItem[]
	meta: RowMeta
}

export interface SectionChangeHistory {
	__typename: "SectionChange"
	diff: SectionChangeItem[]
	meta: SectionMeta
}

export type BoardChange = AreaChangeHistory | RowChangeHistory | SectionChangeHistory

// ============================================================================
// Helper type guards
// ============================================================================

export function isAreaChange(diff: unknown): diff is AreaChange {
	return (
		typeof diff === "object" &&
		diff !== null &&
		"meta" in diff &&
		typeof diff.meta === "object" &&
		diff.meta !== null &&
		"operationType" in diff.meta &&
		["PLACE_TILE", "RESIZE_TILE", "REMOVE_TILE", "SWAP_TILE"].includes(
			(diff.meta as AreaMeta).operationType,
		)
	)
}

export function isRowChange(diff: unknown): diff is RowChange {
	return (
		typeof diff === "object" &&
		diff !== null &&
		"meta" in diff &&
		typeof diff.meta === "object" &&
		diff.meta !== null &&
		"operationType" in diff.meta &&
		["INSERT_ROW", "REMOVE_ROW"].includes((diff.meta as RowMeta).operationType)
	)
}

export function isSectionChange(diff: unknown): diff is SectionChange {
	return (
		typeof diff === "object" &&
		diff !== null &&
		"meta" in diff &&
		typeof diff.meta === "object" &&
		diff.meta !== null &&
		"operationType" in diff.meta &&
		["INSERT_SECTION", "REMOVE_SECTION"].includes((diff.meta as SectionMeta).operationType)
	)
}

// ============================================================================
// Conversion helpers
// ============================================================================

/**
 * Convert old Dimensions to new TileAreaSize enum
 */
export function dimensionsToSize(width: 1 | 2 | 3, height: 1 | 2 | 3): TileAreaSize {
	return `w${width}h${height}` as TileAreaSize
}

/**
 * Convert new TileAreaSize enum to old Dimensions
 */
export function sizeToWidthHeight(size: TileAreaSize): { width: 1 | 2 | 3; height: 1 | 2 | 3 } {
	const match = size.match(/w(\d)h(\d)/)
	if (!match) {
		throw new Error(`Invalid TileAreaSize: ${size}`)
	}
	return {
		width: Number.parseInt(match[1]) as 1 | 2 | 3,
		height: Number.parseInt(match[2]) as 1 | 2 | 3,
	}
}
