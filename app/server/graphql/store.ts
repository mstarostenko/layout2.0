/**
 * In-memory data store for boards and tiles
 * This can be replaced with a real database later
 */

import type { Board, Cell, Tile } from "~/types/board"

interface DataStore {
	boards: Map<string, Board>
	tiles: Map<string, Tile>
}

// Initialize in-memory store
const store: DataStore = {
	boards: new Map(),
	tiles: new Map(),
}

/**
 * Create initial empty board with cells
 */
function createEmptyBoard(id: string, width: 4 = 4, height = 3): Board {
	const cells: Cell[] = []
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			cells.push({ x, y, tileId: null })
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
 * Initialize store with seed data
 */
export function initializeStore() {
	// Create a demo board
	const board1 = createEmptyBoard("board-1", 4, 5)
	store.boards.set("board-1", board1)

	// Create demo tiles
	const demoTiles: Tile[] = [
		{ id: "A", boardId: null, position: null, size: { width: 1, height: 1 } },
		{ id: "B", boardId: null, position: null, size: { width: 1, height: 1 } },
		{ id: "C", boardId: null, position: null, size: { width: 1, height: 1 } },
		{ id: "D", boardId: null, position: null, size: { width: 1, height: 1 } },
		{ id: "E", boardId: null, position: null, size: { width: 1, height: 1 } },
		{ id: "F", boardId: null, position: null, size: { width: 1, height: 1 } },
	]

	for (const tile of demoTiles) {
		store.tiles.set(tile.id, tile)
	}

	// biome-ignore lint/suspicious/noConsole: Initialization logging
	console.log("✅ Data store initialized with demo board and tiles")
}

/**
 * Get board by ID
 */
export function getBoard(id: string): Board | undefined {
	return store.boards.get(id)
}

/**
 * Get all tiles
 */
export function getAllTiles(): Tile[] {
	return Array.from(store.tiles.values())
}

/**
 * Get tiles available for a board (not placed on any board)
 */
export function getAvailableTiles(boardId: string): Tile[] {
	return Array.from(store.tiles.values()).filter((tile) => tile.boardId === null || tile.boardId === boardId)
}

/**
 * Get tile by ID
 */
export function getTile(id: string): Tile | undefined {
	return store.tiles.get(id)
}

/**
 * Update board (used by mutations)
 */
export function updateBoard(board: Board): Board {
	board.updatedAt = new Date().toISOString()
	store.boards.set(board.id, board)
	return board
}

/**
 * Update tile (used by mutations)
 */
export function updateTile(tile: Tile): Tile {
	store.tiles.set(tile.id, tile)
	return tile
}

/**
 * Update cells after tile placement
 */
export function updateCellsAfterPlacement(board: Board, tile: Tile): Board {
	if (!tile.position) return board

	const tilePos = tile.position
	const updatedCells = board.cells.map((cell) => {
		const isOccupied =
			cell.x >= tilePos.x &&
			cell.x < tilePos.x + tile.size.width &&
			cell.y >= tilePos.y &&
			cell.y < tilePos.y + tile.size.height

		if (isOccupied) {
			return { ...cell, tileId: tile.id }
		}
		return cell
	})

	return {
		...board,
		cells: updatedCells,
		version: board.version + 1,
	}
}

/**
 * Clear cells occupied by a tile
 */
export function clearCellsForTile(board: Board, tileId: string): Board {
	const updatedCells = board.cells.map((cell) => {
		if (cell.tileId === tileId) {
			return { ...cell, tileId: null }
		}
		return cell
	})

	return {
		...board,
		cells: updatedCells,
	}
}

/**
 * Check if a position is valid for tile placement
 */
export function canPlaceTile(
	board: Board,
	position: { x: number; y: number },
	size: { width: number; height: number },
	excludeTileId?: string
): boolean {
	// Check bounds
	if (position.x < 0 || position.x >= board.width || position.y < 0) {
		return false
	}

	const bottomRight = {
		x: position.x + size.width - 1,
		y: position.y + size.height - 1,
	}

	if (bottomRight.x >= board.width || bottomRight.y >= board.height) {
		return false
	}

	// Check if cells are empty (or occupied by the tile being resized)
	for (let dy = 0; dy < size.height; dy++) {
		for (let dx = 0; dx < size.width; dx++) {
			const cell = board.cells.find((c) => c.x === position.x + dx && c.y === position.y + dy)
			if (!cell) return false

			if (cell.tileId !== null && cell.tileId !== excludeTileId) {
				return false
			}
		}
	}

	return true
}

/**
 * Expand board height if needed
 */
export function expandBoardIfNeeded(board: Board, requiredHeight: number): Board {
	if (requiredHeight <= board.height) {
		return board
	}

	const additionalCells: Cell[] = []
	for (let y = board.height; y < requiredHeight; y++) {
		for (let x = 0; x < board.width; x++) {
			additionalCells.push({ x, y, tileId: null })
		}
	}

	return {
		...board,
		height: requiredHeight,
		cells: [...board.cells, ...additionalCells],
	}
}
