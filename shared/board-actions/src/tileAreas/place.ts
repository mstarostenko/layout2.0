/**
 * PLACE_TILE action logic
 * Shared between client and server
 */

import type { Imprint, Board, TileArea, AreaChange } from "../types"
import { sizeToWidthHeight, findTileInImprint, createTileArea } from "../helpers"

/**
 * Update board cells after placing a tileArea
 */
function updateBoardCellsAfterPlacement(board: Board, tileArea: TileArea): Board {
	const tilePos = tileArea.position
	const { width, height } = sizeToWidthHeight(tileArea.size)

	const startRow = board.rows.find((r) => r.id === tilePos.rowId)
	if (!startRow) {
		return board
	}

	const sortedRows = [...board.rows].sort((a, b) => a.order - b.order)
	const startRowIndex = sortedRows.findIndex((r) => r.id === startRow.id)
	const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + height)
	const occupiedRowIds = new Set(rowsToOccupy.map((r) => r.id))

	const newCells = board.cells.map((cell) => {
		const isOccupied =
			cell.position.x >= tilePos.x && cell.position.x < tilePos.x + width && occupiedRowIds.has(cell.position.rowId)

		if (isOccupied) {
			return { ...cell, tileArea }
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
 * Private: Revert PLACE_TILE (pure application without checks)
 * UNDO for PLACE means REMOVE the tileArea from board and ADD tile to pool
 */
function revertCommit(imprint: Imprint, change: AreaChange): Imprint {
	const item = change.diff[0]

	// Find tileArea on board
	const cell = imprint.board.cells.find((c) => c.tileArea?.tile.id === item.tileId)
	const tileArea = cell?.tileArea

	if (!tileArea) return imprint

	// Remove tileArea from board cells
	const newCells = imprint.board.cells.map((cell) => {
		if (cell.tileArea?.tile.id === item.tileId) {
			return { ...cell, tileArea: null }
		}
		return cell
	})

	// Add pure tile back to pool
	const newPool = [...imprint.pool, tileArea.tile]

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
 * Check if PLACE_TILE change can be committed
 * Validates all preconditions
 */
export function canCommit(imprint: Imprint, change: AreaChange): boolean {
	if (change.meta.source === "UNDO") {
		return canRevertCommit(imprint, change)
	}

	const item = change.diff[0]

	const tile = findTileInImprint(imprint, item.tileId)
	if (!tile) {
		return false
	}

	if (item.after === null) {
		return false
	}

	// TODO: Add collision detection logic
	// - Check if all required cells are empty
	// - Check if tile fits within board bounds

	return true
}

/**
 * Commit PLACE_TILE change to imprint
 * Pure transformation - assumes canCommit was called
 * USER: Remove tile from pool, create TileArea, place on board
 */
export function commit(imprint: Imprint, change: AreaChange): Imprint {
	if (change.meta.source === "UNDO") {
		return revertCommit(imprint, change)
	}

	const item = change.diff[0]
	const tile = findTileInImprint(imprint, item.tileId)!

	// Create TileArea for placement
	const tileArea = createTileArea(tile, item.after!.position, item.after!.size)

	// Update board with tileArea
	const newBoard = updateBoardCellsAfterPlacement(imprint.board, tileArea)

	// Remove tile from pool
	const newPool = imprint.pool.filter((t) => t.id !== item.tileId)

	return {
		...imprint,
		board: newBoard,
		pool: newPool,
	}
}
