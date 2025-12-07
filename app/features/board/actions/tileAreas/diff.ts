/**
 * Area change types and utilities
 */

/**
 * Area state (position + size)
 */
export interface AreaState {
	position: {
		x: number
		rowId: string
	}
	size: string // TileAreaSize enum
}

/**
 * Single area change item (before/after pattern)
 */
export interface AreaChangeItem {
	tileId: string
	before: AreaState | null
	after: AreaState | null
}

/**
 * Area change with metadata
 */
export interface AreaChange {
	diff: AreaChangeItem[]
	meta: {
		operationType: "PLACE_TILE" | "RESIZE_TILE" | "REMOVE_TILE" | "SWAP_TILE"
		source: string
	}
}

/**
 * Invert an area change for undo operation
 * Swaps before and after states
 */
export function invertCommit(commit: AreaChange): AreaChange {
	return {
		diff: commit.diff.map((change) => ({
			tileId: change.tileId,
			before: change.after,
			after: change.before,
		})),
		meta: commit.meta,
	}
}
