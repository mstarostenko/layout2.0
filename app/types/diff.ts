import type { Tile, Board, Imprint } from "./board"

/**
 * Supported operation types for tile modifications
 */
export type OperationType = "PLACE_TILE" | "RESIZE_TILE" | "REMOVE_TILE" | "SWAP_TILES"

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
	operationType: OperationType
}

/**
 * History state for undo/redo functionality
 *
 * @property past - Stack of applied diffs (max 50 operations)
 * @property future - Stack of undone diffs for redo (cleared on new operation)
 * @property present - Current computed board state
 */
export interface HistoryState {
	past: TileDiff[] // Max 50 operations to prevent memory issues
	future: TileDiff[] // Cleared when new operation is added
	present: Board
}

/**
 * Request payload for applying a diff to the server
 *
 * @property boardId - ID of the board to modify
 * @property version - Expected version for optimistic concurrency control
 * @property diff - The diff to apply
 */
export interface DiffMutationRequest {
	boardId: string
	version: number
	diff: TileDiff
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
	latestHistory?: TileDiff[]
}

/**
 * Input for applyDiff GraphQL mutation (BFF pattern)
 *
 * This matches the API GraphQL schema for applying diffs to imprints.
 * Used by BFF action to communicate with GraphQL API.
 *
 * @property imprintId - ID of the imprint (board) to modify
 * @property version - Expected version for optimistic concurrency control
 * @property diff - The diff to apply
 */
export interface ApplyDiffInput {
	imprintId: string
	version: number
	diff: TileDiff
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
	latestHistory?: TileDiff[]
}
