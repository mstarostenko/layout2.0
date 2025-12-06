/**
 * Diff engine for applying and creating tile and row diffs
 * Core logic for the diff-based board state management
 */

import type { Board, Tile, Position, Dimensions, Row } from "~/types/board"
import type { TileDiff, RowDiff, Diff } from "~/types/diff"
import { updateBoardCellsAfterPlacement, updateBoardCellsAfterRemoval } from "./board"

/**
 * Apply a row diff to board state
 * Uses before/after structure to determine operation (operationType is just a UI label)
 *
 * @param board - Current board state
 * @param diff - Row diff to apply
 * @returns New board state with row diff applied
 */
function applyRowDiff(board: Board, diff: RowDiff): Board {
	// INSERT operation: before=null, after=present
	// Create new row with cells
	if (diff.before === null && diff.after !== null) {
		const newRow: Row = {
			id: diff.rowId,
			order: diff.after.order,
			createdAt: new Date().toISOString(),
		}

		// Insert into rows array and sort by order
		const updatedRows = [...board.rows, newRow].sort((a, b) => a.order - b.order)

		// Create 4 empty cells for the new row (board is always 4 cells wide)
		const newCells = [
			{ x: 0 as const, rowId: diff.rowId, tile: null },
			{ x: 1 as const, rowId: diff.rowId, tile: null },
			{ x: 2 as const, rowId: diff.rowId, tile: null },
			{ x: 3 as const, rowId: diff.rowId, tile: null },
		]

		return {
			...board,
			rows: updatedRows,
			cells: [...board.cells, ...newCells],
		}
	}

	// REMOVE operation: before=present, after=null
	// Remove row and all its cells
	if (diff.before !== null && diff.after === null) {
		const updatedRows = board.rows.filter((r) => r.id !== diff.rowId)
		const updatedCells = board.cells.filter((c) => c.rowId !== diff.rowId)

		return {
			...board,
			rows: updatedRows,
			cells: updatedCells,
		}
	}

	// UPDATE operation: before=present, after=present
	// Update row order (rebalance)
	if (diff.before !== null && diff.after !== null) {
		const updatedRows = board.rows
			.map((r) => (r.id === diff.rowId ? { ...r, order: diff.after!.order } : r))
			.sort((a, b) => a.order - b.order)

		return {
			...board,
			rows: updatedRows,
		}
	}

	return board
}

/**
 * Apply a diff to a board state
 * Returns new board with diff applied
 *
 * operationType is used only for type discrimination (RowDiff vs TileDiff)
 * Actual operation logic is determined by before/after structure:
 *
 * Tile operations (TileDiff):
 * - Insert: before=null, after=present (place new tile)
 * - Delete: before=present, after=null (remove tile)
 * - Update: before=present, after=present (resize/move tile)
 *
 * Row operations (RowDiff):
 * - Insert: before=null, after=present (add new row with empty cells)
 * - Delete: before=present, after=null (remove row and all its cells)
 * - Update: before=present, after=present (update row order/rebalance)
 *
 * @param board - Current board state
 * @param diff - Diff to apply (TileDiff or RowDiff)
 * @param tiles - All available tiles (needed for TileDiff operations)
 * @returns New board state with diff applied
 */
export function applyDiff(board: Board, diff: Diff, tiles: Tile[]): Board {
	// Use operationType for type discrimination (is this RowDiff or TileDiff?)
	if (
		diff.operationType === "INSERT_ROW" ||
		diff.operationType === "REMOVE_ROW" ||
		diff.operationType === "REORDER_ROW"
	) {
		return applyRowDiff(board, diff as RowDiff)
	}

	// Handle TileDiff operations
	const tileDiff = diff as TileDiff

	// Handle delete operation
	if (tileDiff.after === null) {
		return updateBoardCellsAfterRemoval(board, tileDiff.tileId)
	}

	// Handle insert operation
	if (tileDiff.before === null) {
		const tileToInsert: Tile = {
			id: tileDiff.tileId,
			...(tileDiff.after as Partial<Tile>),
		} as Tile

		// Validate that target row exists
		if (tileToInsert.position) {
			const targetRow = board.rows.find((r) => r.id === tileToInsert.position!.rowId)
			if (!targetRow) {
				console.warn(`Cannot place tile ${tileDiff.tileId}: row ${tileToInsert.position.rowId} not found`)
				return board
			}
		}

		return updateBoardCellsAfterPlacement(board, tileToInsert)
	}

	// Handle update operation (resize or move)
	// First remove the tile from its old position
	let updatedBoard = updateBoardCellsAfterRemoval(board, tileDiff.tileId)

	// Find the current tile to get full data
	const currentTile = tiles.find((t) => t.id === tileDiff.tileId)
	if (!currentTile) {
		console.warn(`Tile ${tileDiff.tileId} not found in tiles array`)
		return board
	}

	// Merge the after state with current tile
	const updatedTile: Tile = {
		...currentTile,
		...(tileDiff.after as Partial<Tile>),
	}

	// Validate that target row exists
	if (updatedTile.position) {
		const targetRow = updatedBoard.rows.find((r) => r.id === updatedTile.position!.rowId)
		if (!targetRow) {
			console.warn(`Cannot update tile ${tileDiff.tileId}: row ${updatedTile.position.rowId} not found`)
			return board
		}
	}

	// Place the tile at its new position/size
	return updateBoardCellsAfterPlacement(updatedBoard, updatedTile)
}

/**
 * Invert a diff for undo operation
 * Swaps before and after states
 * operationType is preserved as it's just a UI label, not used for logic
 *
 * @param diff - Original diff to invert (TileDiff or RowDiff)
 * @returns Inverted diff
 */
export function invertDiff(diff: Diff): Diff {
	return {
		...diff,
		before: diff.after,
		after: diff.before,
	} as Diff
}

/**
 * Create a diff for placing a tile from TileExplorer onto the board
 *
 * @param tile - Tile being placed
 * @param position - Position where tile is being placed (with rowId)
 * @param boardId - ID of the board
 * @returns TileDiff representing the place operation
 */
export function createPlaceTileDiff(tile: Tile, position: Position, boardId: string): TileDiff {
	return {
		tileId: tile.id,
		before: null, // null = insert operation
		after: {
			boardId,
			position: {
				x: position.x,
				rowId: position.rowId,
			},
			size: {
				width: tile.size.width,
				height: tile.size.height,
			},
		},
		operationType: "PLACE_TILE",
	}
}

/**
 * Create a diff for resizing a tile at its current position
 *
 * @param tile - Tile being resized
 * @param newSize - New size for the tile
 * @returns TileDiff representing the resize operation
 */
export function createResizeTileDiff(tile: Tile, newSize: Dimensions): TileDiff {
	if (!tile.position) {
		throw new Error(`Cannot resize tile ${tile.id} without position`)
	}

	return {
		tileId: tile.id,
		before: {
			size: {
				width: tile.size.width,
				height: tile.size.height,
			},
			position: {
				x: tile.position.x,
				rowId: tile.position.rowId,
			},
		},
		after: {
			size: {
				width: newSize.width,
				height: newSize.height,
			},
			position: {
				x: tile.position.x,
				rowId: tile.position.rowId,
			},
		},
		operationType: "RESIZE_TILE",
	}
}

/**
 * Create a diff for removing a tile from the board
 *
 * @param tile - Tile being removed
 * @returns TileDiff representing the remove operation
 */
export function createRemoveTileDiff(tile: Tile): TileDiff {
	if (!tile.position) {
		throw new Error(`Cannot remove tile ${tile.id} without position`)
	}

	return {
		tileId: tile.id,
		before: {
			boardId: tile.boardId as string,
			position: {
				x: tile.position.x,
				rowId: tile.position.rowId,
			},
			size: {
				width: tile.size.width,
				height: tile.size.height,
			},
		},
		after: null, // null = delete operation
		operationType: "REMOVE_TILE",
	}
}

/**
 * Create a diff for swapping two tiles
 * This creates a compound operation that swaps positions
 *
 * @param tile1 - First tile
 * @param tile2 - Second tile
 * @returns Array of TileDiffs representing the swap operation
 */
export function createSwapTilesDiff(tile1: Tile, tile2: Tile): TileDiff[] {
	if (!tile1.position || !tile2.position) {
		throw new Error("Cannot swap tiles without positions")
	}

	return [
		{
			tileId: tile1.id,
			before: {
				position: {
					x: tile1.position.x,
					rowId: tile1.position.rowId,
				},
				size: {
					width: tile1.size.width,
					height: tile1.size.height,
				},
			},
			after: {
				position: {
					x: tile2.position.x,
					rowId: tile2.position.rowId,
				},
				size: {
					width: tile1.size.width,
					height: tile1.size.height,
				},
			},
			operationType: "SWAP_TILES",
		},
		{
			tileId: tile2.id,
			before: {
				position: {
					x: tile2.position.x,
					rowId: tile2.position.rowId,
				},
				size: {
					width: tile2.size.width,
					height: tile2.size.height,
				},
			},
			after: {
				position: {
					x: tile1.position.x,
					rowId: tile1.position.rowId,
				},
				size: {
					width: tile2.size.width,
					height: tile2.size.height,
				},
			},
			operationType: "SWAP_TILES",
		},
	]
}

/**
 * Strip __typename fields from an object (added by Apollo Client)
 * GraphQL Input types don't accept __typename, so we must remove it before sending
 *
 * @param obj - Object that may contain __typename fields
 * @returns Clean object without __typename fields
 */
export function stripTypename<T>(obj: T): T {
	if (obj === null || obj === undefined) {
		return obj
	}

	if (Array.isArray(obj)) {
		return obj.map((item) => stripTypename(item)) as T
	}

	if (typeof obj === "object") {
		const cleaned: Record<string, unknown> = {}
		for (const key in obj) {
			if (key !== "__typename") {
				cleaned[key] = stripTypename((obj as Record<string, unknown>)[key])
			}
		}
		return cleaned as T
	}

	return obj
}
