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
	| "REORDER_ROW"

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
	operationType: "PLACE_TILE" | "RESIZE_TILE" | "REMOVE_TILE" | "SWAP_TILES"
}

/**
 * Represents a single change to a row
 * Used for INSERT_ROW, REMOVE_ROW, and REORDER_ROW operations
 *
 * @property rowId - ID of the row being modified
 * @property before - Row state before the operation (null for insert, contains order for delete/reorder)
 * @property after - Row state after the operation (null for delete, contains order for insert/reorder)
 * @property operationType - Type of row operation performed
 */
export interface RowDiff {
	rowId: string
	before: { order: number } | null // null for INSERT_ROW
	after: { order: number } | null // null for REMOVE_ROW
	operationType: "INSERT_ROW" | "REMOVE_ROW" | "REORDER_ROW"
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
