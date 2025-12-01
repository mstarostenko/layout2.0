/**
 * TodoList Types
 *
 * TodoList domain mirrors Board architecture but with simpler domain:
 * - TodoItem instead of Tile (text-based, no grid positioning)
 * - TodoList instead of Board + Pool (single list with version)
 * - TodoDiff with before/after pattern (same as TileDiff)
 * - Same OCC semantics: version numbers, conflict detection
 * - Same history patterns: undo/redo with 50-operation limit
 */

/**
 * TodoItem - represents a single todo item
 */
export interface TodoItem {
	id: string
	listId: string
	text: string
	completed: boolean
	order: number // For ordering items in the list
	createdAt: string
}

/**
 * TodoList - container with version for OCC
 */
export interface TodoList {
	id: string
	version: number // For optimistic concurrency control
	items: TodoItem[]
	updatedAt: string
	updatedBy: string
}

/**
 * TodoDiff - before/after pattern for changes
 * Follows the same pattern as TileDiff in the Board feature
 */
export interface TodoDiff {
	itemId: string
	before: Partial<TodoItem> | null // null = insert operation
	after: Partial<TodoItem> | null // null = delete operation
	operationType: "ADD_ITEM" | "TOGGLE_COMPLETE" | "EDIT_TEXT" | "DELETE_ITEM"
}

/**
 * History state for undo/redo
 */
export interface TodoHistoryState {
	past: TodoDiff[] // Max 50 operations
	future: TodoDiff[] // Cleared on new operation
	present: TodoList
}

/**
 * Response from applyTodoDiff API call
 */
export interface ApplyTodoDiffResponse {
	ok: boolean
	latestVersion?: number
	latestList?: TodoList
	latestHistory?: TodoDiff[]
}

/**
 * Input for applyTodoDiff API call
 */
export interface ApplyTodoDiffInput {
	listId: string
	version: number // Client's current version
	diff: TodoDiff
}
