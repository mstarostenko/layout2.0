/**
 * RESIZE_TILE action logic
 * Shared between client and server
 */

import type { Imprint, Board, Tile, AreaChange } from "../types"
import { sizeToWidthHeight, findTileInImprint } from "../helpers"

/**
 * Update board cells after placing a tile
 */
function updateBoardCellsAfterPlacement(board: Board, tile: Tile): Board {
	if (!tile.position) return board

	const tilePos = tile.position
	const { width, height } = sizeToWidthHeight(tile.size)

	const startRow = board.rows.find((r) => r.id === tilePos.rowId)
	if (!startRow) {
		console.warn(`Row ${tilePos.rowId} not found`)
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
			return { ...cell, tile }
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
 * Private: Revert RESIZE_TILE (pure application without checks)
 * UNDO for RESIZE means return to before size/position
 */
function revertCommit(imprint: Imprint, change: AreaChange): Imprint {
	const item = change.diff[0]
	const tile = findTileInImprint(imprint, item.tileId)!

	// Remove from old position
	let updated = updateBoardCellsAfterRemoval(imprint.board, tile.id)

	// Place at after position with after size (after inversion)
	const updatedTile: Tile = {
		...tile,
		position: item.after!.position,
		size: item.after!.size,
	}

	const newBoard = updateBoardCellsAfterPlacement(updated, updatedTile)

	return {
		...imprint,
		board: newBoard,
		pool: imprint.pool, // Pool unchanged for RESIZE
	}
}

/**
 * Check if RESIZE_TILE change can be committed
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

	if (item.before === null || item.after === null) {
		return false
	}

	// TODO: Add validation logic
	// - Check if tile can fit with new size
	// - Check if cells are available or occupied by this tile

	return true
}

/**
 * Commit RESIZE_TILE change to imprint
 * Pure transformation - assumes canCommit was called
 */
export function commit(imprint: Imprint, change: AreaChange): Imprint {
	if (change.meta.source === "UNDO") {
		return revertCommit(imprint, change)
	}

	const item = change.diff[0]
	const tile = findTileInImprint(imprint, item.tileId)!

	// Remove from old position
	let updated = updateBoardCellsAfterRemoval(imprint.board, tile.id)

	// Place at new position with new size
	const updatedTile: Tile = {
		...tile,
		position: item.after!.position,
		size: item.after!.size,
	}

	const newBoard = updateBoardCellsAfterPlacement(updated, updatedTile)

	return {
		...imprint,
		board: newBoard,
		pool: imprint.pool, // Pool unchanged for RESIZE
	}
}
