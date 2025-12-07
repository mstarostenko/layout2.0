/**
 * REMOVE_TILE action logic
 * Shared between client and server
 */

import type { Imprint, Board, Tile, AreaChange } from "../types"
import { sizeToWidthHeight, findTileInImprint, tileForPool } from "../helpers"

/**
 * Update board cells after removing a tile
 */
function updateBoardCellsAfterRemoval(board: Board, tileId: string): Board {
	const newCells = board.cells.map((cell) => {
		if (cell.tile?.id === tileId) {
			return { ...cell, tile: null }
		}
		return cell
	})

	return {
		...board,
		cells: newCells,
		updatedAt: new Date().toISOString(),
	}
}

/**
 * Private: Check if UNDO can be reverted
 * Trust the history - always valid
 */
function canRevertCommit(_imprint: Imprint, _change: AreaChange): boolean {
	return true
}

/**
 * Private: Revert REMOVE_TILE (pure application without checks)
 * UNDO for REMOVE means PLACE the tile back on board and REMOVE from pool
 */
function revertCommit(imprint: Imprint, change: AreaChange): Imprint {
	const item = change.diff[0]
	const tile = findTileInImprint(imprint, item.tileId)!

	// Place tile back on board at after position (after inversion)
	const updatedTile: Tile = {
		...tile,
		boardId: imprint.board.id,
		position: item.after!.position,
		size: item.after!.size,
	}

	// Update cells to place tile
	if (!updatedTile.position) return imprint

	const tilePos = updatedTile.position
	const { width, height } = sizeToWidthHeight(updatedTile.size)

	const startRow = imprint.board.rows.find((r) => r.id === tilePos.rowId)
	if (!startRow) return imprint

	const sortedRows = [...imprint.board.rows].sort((a, b) => a.order - b.order)
	const startRowIndex = sortedRows.findIndex((r) => r.id === startRow.id)
	const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + height)
	const occupiedRowIds = new Set(rowsToOccupy.map((r) => r.id))

	const newCells = imprint.board.cells.map((cell) => {
		const isOccupied =
			cell.position.x >= tilePos.x && cell.position.x < tilePos.x + width && occupiedRowIds.has(cell.position.rowId)

		if (isOccupied) {
			return { ...cell, tile: updatedTile }
		}
		return cell
	})

	// Remove tile from pool
	const newPool = imprint.pool.filter((t) => t.id !== item.tileId)

	return {
		...imprint,
		board: {
			...imprint.board,
			cells: newCells,
			updatedAt: new Date().toISOString(),
		},
		pool: newPool,
	}
}

/**
 * Check if REMOVE_TILE change can be committed
 * Validates all preconditions
 */
export function canCommit(imprint: Imprint, change: AreaChange): boolean {
	if (change.meta.source === "UNDO") {
		return canRevertCommit(imprint, change)
	}

	const item = change.diff[0]
	const tile = findTileInImprint(imprint, item.tileId)
	return !!tile
}

/**
 * Commit REMOVE_TILE change to imprint
 * Pure transformation - assumes canCommit was called
 * USER: Remove tile from board, add to pool
 */
export function commit(imprint: Imprint, change: AreaChange): Imprint {
	if (change.meta.source === "UNDO") {
		return revertCommit(imprint, change)
	}

	const item = change.diff[0]
	const tile = findTileInImprint(imprint, item.tileId)!

	const newBoard = updateBoardCellsAfterRemoval(imprint.board, tile.id)

	// Add tile to pool
	const newPool = [...imprint.pool, tileForPool(tile)]

	return {
		...imprint,
		board: newBoard,
		pool: newPool,
	}
}
