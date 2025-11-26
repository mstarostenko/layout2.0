/**
 * Core domain types for the Board system
 */

/**
 * Valid tile sizes
 * Format: WIDTHxHEIGHT where both dimensions can be 1, 2, or 3
 */
export type TileSize = "1x1" | "1x2" | "1x3" | "2x1" | "2x2" | "2x3" | "3x1" | "3x2" | "3x3"

/**
 * Position on the board grid
 */
export interface Position {
	x: number // 0-3 (board is always 4 cells wide)
	y: number // 0 to infinity
}

/**
 * Dimensions of a tile
 */
export interface Dimensions {
	width: 1 | 2 | 3
	height: 1 | 2 | 3
}

/**
 * Represents a single cell in the board grid
 * The board is stored as a flat array of cells
 */
export interface Cell {
	x: number
	y: number
	tile: Tile | null // null means empty cell
}

/**
 * A tile that can be placed on the board or exist in TileExplorer
 */
export interface Tile {
	id: string
	boardId: string | null // null if in TileExplorer, boardId if placed
	position: Position | null // null if in TileExplorer
	size: Dimensions
	// Additional metadata can be added here as needed
}

/**
 * The board state
 */
export interface Board {
	id: string
	version: number // For optimistic concurrency control
	width: 4 // Always 4 cells wide
	height: number // Dynamic height, minimum 3
	cells: Cell[] // Flat array of all cells (width * height cells)
	updatedAt: string // ISO timestamp
	updatedBy: string // User ID who last updated
}

/**
 * Swap mode for tile swapping
 */
export enum SwapMode {
	/** Tiles swap positions and adopt each other's sizes */
	WITHOUT_MAINTAINING_SIZE = "WITHOUT_MAINTAINING_SIZE",
	/** Tiles swap positions but keep their original sizes */
	WITH_MAINTAINING_SIZE = "WITH_MAINTAINING_SIZE",
}

/**
 * Result of a board operation
 */
export interface BoardOperationResult {
	success: boolean
	board: Board // Updated board state
	conflict: ConflictInfo | null // Present if there was a version conflict
	appliedVersion: number // Server's current version after operation
}

/**
 * Information about a conflict when optimistic update fails
 */
export interface ConflictInfo {
	expectedVersion: number // Version client expected
	actualVersion: number // Actual version on server
	conflictingOperation: string // Description of what caused conflict
	updatedBy: string // User who made the conflicting change
}

/**
 * Imprint - Aggregate root containing board and available tile pool
 * Server computes which tiles are in pool vs on board
 */
export interface Imprint {
	id: string
	board: Board
	pool: Tile[] // Tiles available in sidebar (not placed on board)
}

/**
 * Parse TileSize string into Dimensions object
 */
export function parseTileSize(size: TileSize): Dimensions {
	const [width, height] = size.split("x").map(Number) as [1 | 2 | 3, 1 | 2 | 3]
	return { width, height }
}

/**
 * Format Dimensions object into TileSize string
 */
export function formatTileSize(dimensions: Dimensions): TileSize {
	return `${dimensions.width}x${dimensions.height}` as TileSize
}

/**
 * Calculate total area of a tile
 */
export function calculateTileArea(dimensions: Dimensions): number {
	return dimensions.width * dimensions.height
}
