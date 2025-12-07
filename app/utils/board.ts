/**
 * Utility functions for board manipulation and validation
 */

import type { Board, Cell, Dimensions, Position, Tile, Row } from "~/types/board"
import { calculateTileArea } from "~/types/board"
import { sizeToWidthHeight } from "~/types/diff"

/**
 * Create an empty board with given dimensions
 */
export function createEmptyBoard(id: string, width: 4 = 4, initialRowCount = 3): Board {
	const rows: Row[] = []
	const cells: Cell[] = []

	// Create rows with stable IDs and integer order
	for (let i = 0; i < initialRowCount; i++) {
		const rowId = `row-${id}-${i}`
		rows.push({
			id: rowId,
			order: i,
			createdAt: new Date().toISOString(),
		})

		// Create 4 empty cells for this row
		for (let x = 0; x < width; x++) {
			cells.push({ position: { x, rowId }, tile: null })
		}
	}

	return {
		id,
		version: 0,
		width: 4,
		rows,
		cells,
		updatedAt: new Date().toISOString(),
		updatedBy: "system",
	}
}

/**
 * Get a cell at specific position
 */
export function getCellAt(board: Board, position: Position): Cell | undefined {
	return board.cells.find((cell) => cell.position.x === position.x && cell.position.rowId === position.rowId)
}

/**
 * Check if a position is within board bounds
 */
export function isPositionValid(board: Board, position: Position): boolean {
	const rowExists = board.rows.some((r) => r.id === position.rowId)
	return position.x >= 0 && position.x < board.width && rowExists
}

/**
 * Get all cells occupied by a tile
 * With rowId-based coordinates, this requires knowing the board to get row order
 */
export function getCellsOccupiedByTile(board: Board, tile: Tile): Position[] {
	if (!tile.position) return []

	const positions: Position[] = []

	// Find the starting row
	const startRow = board.rows.find((r) => r.id === tile.position!.rowId)
	if (!startRow) return []

	// Convert TileAreaSize to dimensions
	const { width, height } = sizeToWidthHeight(tile.size)

	// Get sorted rows to determine which rows the tile spans
	const sortedRows = [...board.rows].sort((a, b) => a.order - b.order)
	const startRowIndex = sortedRows.findIndex((r) => r.id === startRow.id)
	const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + height)

	// Generate positions for all cells
	for (const row of rowsToOccupy) {
		for (let dx = 0; dx < width; dx++) {
			positions.push({
				x: tile.position.x + dx,
				rowId: row.id,
			})
		}
	}

	return positions
}

/**
 * Check if a tile can be placed at a specific position
 * Validates:
 * - Position is within bounds
 * - All required cells are empty
 * - Tile fits within available rows
 */
export function canPlaceTile(board: Board, position: Position, size: Dimensions): boolean {
	// Check if starting position is valid
	if (!isPositionValid(board, position)) {
		return false
	}

	// Check x bounds (rightmost position)
	if (position.x + size.width > board.width) {
		return false
	}

	// Find the starting row
	const startRow = board.rows.find((r) => r.id === position.rowId)
	if (!startRow) return false

	// Get sorted rows to check if we have enough rows for tile height
	const sortedRows = [...board.rows].sort((a, b) => a.order - b.order)
	const startRowIndex = sortedRows.findIndex((r) => r.id === startRow.id)

	// Check if there are enough rows below the starting row
	if (startRowIndex + size.height > sortedRows.length) {
		return false
	}

	const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + size.height)

	// Check if all cells are empty
	for (const row of rowsToOccupy) {
		for (let dx = 0; dx < size.width; dx++) {
			const cell = getCellAt(board, { x: position.x + dx, rowId: row.id })
			if (!cell || cell.tile !== null) {
				return false
			}
		}
	}

	return true
}

/**
 * Check if a tile can be resized at its current position
 */
export function canResizeTile(board: Board, tile: Tile, newSize: Dimensions, _tiles: Tile[]): boolean {
	if (!tile.position) return false

	// Check x bounds
	if (tile.position.x + newSize.width > board.width) {
		return false
	}

	// Find the starting row
	const startRow = board.rows.find((r) => r.id === tile.position!.rowId)
	if (!startRow) return false

	// Get sorted rows to check if we have enough rows for new height
	const sortedRows = [...board.rows].sort((a, b) => a.order - b.order)
	const startRowIndex = sortedRows.findIndex((r) => r.id === startRow.id)

	// Check if there are enough rows below the starting row
	if (startRowIndex + newSize.height > sortedRows.length) {
		return false
	}

	const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + newSize.height)

	// Check if all required cells are either empty or occupied by this tile
	for (const row of rowsToOccupy) {
		for (let dx = 0; dx < newSize.width; dx++) {
			const pos = { x: tile.position.x + dx, rowId: row.id }
			const cell = getCellAt(board, pos)

			if (!cell) return false

			// Cell must be empty or belong to the tile being resized
			if (cell.tile !== null && cell.tile.id !== tile.id) {
				return false
			}
		}
	}

	return true
}

/**
 * Find tiles that can be swapped with maintaining size
 * Returns positions where target tiles have the same total area
 */
export function findValidSwapTargetsWithMaintainSize(
	board: Board,
	sourceTile: Tile,
	tiles: Tile[]
): Array<{ tiles: Tile[]; totalArea: number }> {
	const sourceArea = calculateTileArea(sourceTile.size)
	const validTargets: Array<{ tiles: Tile[]; totalArea: number }> = []

	// Get all tiles on the board (excluding source)
	const boardTiles = tiles.filter((t) => t.boardId === board.id && t.id !== sourceTile.id && t.position !== null)

	// For simplicity, check single tile swaps first
	for (const tile of boardTiles) {
		const tileArea = calculateTileArea(tile.size)
		if (tileArea === sourceArea) {
			validTargets.push({ tiles: [tile], totalArea: tileArea })
		}
	}

	// TODO: Implement multi-tile swap detection (e.g., 1x2 can swap with 1x1 + 1x1)
	// This requires more complex spatial analysis to find contiguous tile groups

	return validTargets
}

/**
 * Get all tiles at or overlapping a specific position
 * Note: With rowId-based coordinates, this requires the board to check row order
 */
export function getTilesAtPosition(board: Board, position: Position, tiles: Tile[]): Tile[] {
	// Find the order of the target position's row
	const targetRow = board.rows.find((r) => r.id === position.rowId)
	if (!targetRow) return []

	return tiles.filter((tile) => {
		if (!tile.position) return false

		// Convert TileAreaSize to dimensions
		const { width, height } = sizeToWidthHeight(tile.size)

		// Check x overlap
		if (position.x < tile.position.x || position.x >= tile.position.x + width) {
			return false
		}

		// Check row overlap by comparing orders
		const tileStartRow = board.rows.find((r) => r.id === tile.position!.rowId)
		if (!tileStartRow) return false

		const sortedRows = [...board.rows].sort((a, b) => a.order - b.order)
		const tileStartIndex = sortedRows.findIndex((r) => r.id === tileStartRow.id)
		const tileEndIndex = tileStartIndex + height - 1
		const targetIndex = sortedRows.findIndex((r) => r.id === targetRow.id)

		return targetIndex >= tileStartIndex && targetIndex <= tileEndIndex
	})
}

/**
 * Update board cells after placing a tile
 */
export function updateBoardCellsAfterPlacement(board: Board, tile: Tile): Board {
	if (!tile.position) return board

	const tilePos = tile.position

	// Convert TileAreaSize to dimensions
	const { width, height } = sizeToWidthHeight(tile.size)

	// Find the starting row
	const startRow = board.rows.find((r) => r.id === tilePos.rowId)
	if (!startRow) {
		console.warn(`Row ${tilePos.rowId} not found`)
		return board
	}

	// Get rows sorted by order to determine which rows the tile spans
	const sortedRows = [...board.rows].sort((a, b) => a.order - b.order)
	const startRowIndex = sortedRows.findIndex((r) => r.id === startRow.id)
	const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + height)
	const occupiedRowIds = new Set(rowsToOccupy.map((r) => r.id))

	const newCells = board.cells.map((cell) => {
		// Check if this cell is occupied by the tile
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
		// NOTE: Version is managed by server only, not incremented on client
		updatedAt: new Date().toISOString(),
	}
}

/**
 * Update board cells after removing a tile
 */
export function updateBoardCellsAfterRemoval(board: Board, tileId: string): Board {
	const newCells = board.cells.map((cell) => {
		if (cell.tile?.id === tileId) {
			return { ...cell, tile: null }
		}
		return cell
	})

	return {
		...board,
		cells: newCells,
		// NOTE: Version is managed by server only, not incremented on client
		updatedAt: new Date().toISOString(),
	}
}
