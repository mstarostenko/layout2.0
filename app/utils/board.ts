/**
 * Utility functions for board manipulation and validation
 */

import type { Board, Cell, Dimensions, Position, Tile } from "~/types/board"
import { calculateTileArea } from "~/types/board"

/**
 * Create an empty board with given dimensions
 */
export function createEmptyBoard(id: string, width: 4 = 4, height = 3): Board {
	const cells: Cell[] = []
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			cells.push({ x, y, tile: null })
		}
	}

	return {
		id,
		version: 0,
		width: 4,
		height,
		cells,
		updatedAt: new Date().toISOString(),
		updatedBy: "system",
	}
}

/**
 * Get a cell at specific position
 */
export function getCellAt(board: Board, position: Position): Cell | undefined {
	return board.cells.find((cell) => cell.x === position.x && cell.y === position.y)
}

/**
 * Check if a position is within board bounds
 */
export function isPositionValid(board: Board, position: Position): boolean {
	return position.x >= 0 && position.x < board.width && position.y >= 0 && position.y < board.height
}

/**
 * Get all cells occupied by a tile
 */
export function getCellsOccupiedByTile(tile: Tile): Position[] {
	if (!tile.position) return []

	const positions: Position[] = []
	for (let dy = 0; dy < tile.size.height; dy++) {
		for (let dx = 0; dx < tile.size.width; dx++) {
			positions.push({
				x: tile.position.x + dx,
				y: tile.position.y + dy,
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
 * - Tile fits within board dimensions
 */
export function canPlaceTile(board: Board, position: Position, size: Dimensions): boolean {
	// Check if top-left corner is valid
	if (!isPositionValid(board, position)) {
		return false
	}

	// Check if tile fits within board bounds
	const bottomRight = {
		x: position.x + size.width - 1,
		y: position.y + size.height - 1,
	}

	if (!isPositionValid(board, bottomRight)) {
		return false
	}

	// Check if all required cells are empty
	for (let dy = 0; dy < size.height; dy++) {
		for (let dx = 0; dx < size.width; dx++) {
			const cell = getCellAt(board, { x: position.x + dx, y: position.y + dy })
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

	// Check if new size fits within board
	const bottomRight = {
		x: tile.position.x + newSize.width - 1,
		y: tile.position.y + newSize.height - 1,
	}

	if (!isPositionValid(board, bottomRight)) {
		return false
	}

	// Check if all required cells are either empty or occupied by this tile
	for (let dy = 0; dy < newSize.height; dy++) {
		for (let dx = 0; dx < newSize.width; dx++) {
			const pos = { x: tile.position.x + dx, y: tile.position.y + dy }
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
 */
export function getTilesAtPosition(position: Position, tiles: Tile[]): Tile[] {
	return tiles.filter((tile) => {
		if (!tile.position) return false

		return (
			position.x >= tile.position.x &&
			position.x < tile.position.x + tile.size.width &&
			position.y >= tile.position.y &&
			position.y < tile.position.y + tile.size.height
		)
	})
}

/**
 * Update board cells after placing a tile
 */
export function updateBoardCellsAfterPlacement(board: Board, tile: Tile): Board {
	if (!tile.position) return board

	const tilePos = tile.position // Type narrowing
	const newCells = board.cells.map((cell) => {
		// Check if this cell is occupied by the tile
		const isOccupied =
			cell.x >= tilePos.x &&
			cell.x < tilePos.x + tile.size.width &&
			cell.y >= tilePos.y &&
			cell.y < tilePos.y + tile.size.height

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

/**
 * Expand board height if needed (add rows)
 */
export function expandBoardHeight(board: Board, newHeight: number): Board {
	if (newHeight <= board.height) return board

	const additionalCells: Cell[] = []
	for (let y = board.height; y < newHeight; y++) {
		for (let x = 0; x < board.width; x++) {
			additionalCells.push({ x, y, tile: null })
		}
	}

	return {
		...board,
		height: newHeight,
		cells: [...board.cells, ...additionalCells],
	}
}

/**
 * Check if board needs height expansion for a tile placement
 */
export function needsHeightExpansion(board: Board, position: Position, size: Dimensions): boolean {
	const requiredHeight = position.y + size.height
	return requiredHeight > board.height
}

/**
 * Calculate required height for a tile placement
 */
export function calculateRequiredHeight(position: Position, size: Dimensions): number {
	return position.y + size.height
}
