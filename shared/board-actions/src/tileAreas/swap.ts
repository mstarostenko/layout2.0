/**
 * SWAP_TILE action logic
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
 * Private: Revert SWAP_TILE (pure application without checks)
 * UNDO for SWAP means return tiles to before positions
 */
function revertCommit(imprint: Imprint, change: AreaChange): Imprint {
	let updated = imprint.board

	for (const item of change.diff) {
		const tile = findTileInImprint(imprint, item.tileId)!

		// Remove from current position
		updated = updateBoardCellsAfterRemoval(updated, tile.id)

		// Place at after position (after inversion)
		const updatedTile: Tile = {
			...tile,
			position: item.after!.position,
			size: item.after!.size,
		}

		updated = updateBoardCellsAfterPlacement(updated, updatedTile)
	}

	return {
		...imprint,
		board: updated,
		pool: imprint.pool, // Pool unchanged for SWAP
	}
}

/**
 * Check if SWAP_TILE change can be committed
 * Validates all preconditions - both tiles must exist
 */
export function canCommit(imprint: Imprint, change: AreaChange): boolean {
	if (change.meta.source === "UNDO") {
		return canRevertCommit(imprint, change)
	}

	// Validate all items in the swap
	for (const item of change.diff) {
		const tile = findTileInImprint(imprint, item.tileId)
		if (!tile) {
			return false
		}

		if (item.before === null || item.after === null) {
			return false
		}
	}

	return true
}

/**
 * Commit SWAP_TILE change to imprint
 * Pure transformation - assumes canCommit was called
 * Processes all items in the swap (both tiles)
 */
export function commit(imprint: Imprint, change: AreaChange): Imprint {
	if (change.meta.source === "UNDO") {
		return revertCommit(imprint, change)
	}

	let updated = imprint.board

	for (const item of change.diff) {
		const tile = findTileInImprint(imprint, item.tileId)!

		// Remove from old position
		updated = updateBoardCellsAfterRemoval(updated, tile.id)

		// Place at new position
		const updatedTile: Tile = {
			...tile,
			position: item.after!.position,
			size: item.after!.size,
		}

		updated = updateBoardCellsAfterPlacement(updated, updatedTile)
	}

	return {
		...imprint,
		board: updated,
		pool: imprint.pool, // Pool unchanged for SWAP
	}
}
