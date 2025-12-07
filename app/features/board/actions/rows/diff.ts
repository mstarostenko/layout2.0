/**
 * Row change types and utilities
 */

/**
 * Tile position in a row (for REMOVE_ROW undo)
 */
export interface RowTilePosition {
	tileId: string
	x: number
	size: string
}

/**
 * Single row change item (before/after pattern)
 */
export interface RowChangeItem {
	rowId: string
	before: { order: number; tiles?: RowTilePosition[] } | null
	after: { order: number; tiles?: RowTilePosition[] } | null
}

/**
 * Row change with metadata
 */
export interface RowChange {
	diff: RowChangeItem[]
	meta: {
		operationType: "INSERT_ROW" | "REMOVE_ROW"
		source: string
	}
}

/**
 * Invert a row change for undo operation
 * Swaps before and after states
 */
export function invertCommit(commit: RowChange): RowChange {
	return {
		diff: commit.diff.map((change) => ({
			rowId: change.rowId,
			before: change.after,
			after: change.before,
		})),
		meta: commit.meta,
	}
}
