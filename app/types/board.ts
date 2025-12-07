/**
 * Core domain types for the Board system
 */

import type { TileAreaSize } from "./diff"

/**
 * Valid tile sizes
 * Format: WIDTHxHEIGHT where both dimensions can be 1, 2, or 3
 */
export type TileSize = "1x1" | "1x2" | "1x3" | "2x1" | "2x2" | "2x3" | "3x1" | "3x2" | "3x3"

/**
 * Represents a single row in the board
 * Each row has a stable ID and order for sorting
 */
export interface Row {
	id: string // Unique identifier (UUID)
	order: number // Numeric order for sorting (can be fractional: 0, 1, 1.5, 2...)
	createdAt: string // ISO timestamp
}

/**
 * Position on the board grid
 * Uses stable row IDs instead of numeric y-coordinates
 */
export interface Position {
	x: number // 0-3 (board is always 4 cells wide)
	rowId: string // ID of the row (stable reference)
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
 * Each cell references a row by its stable ID
 */
export interface Cell {
	position: {
		x: number // 0-3
		rowId: string // References Row.id
	}
	tile: Tile | null // null means empty cell
}

/**
 * A tile that can be placed on the board or exist in TileExplorer
 */
export interface Tile {
	id: string
	boardId: string | null // null if in TileExplorer, boardId if placed
	position: Position | null // null if in TileExplorer
	size: TileAreaSize // TileAreaSize enum (e.g., "w1h1", "w2h3")
	// Additional metadata can be added here as needed
}

/**
 * The board state
 */
export interface Board {
	id: string
	version: number // For optimistic concurrency control
	width: 4 // Always 4 cells wide
	rows: Row[] // Array of rows with stable IDs (height computed as rows.length)
	cells: Cell[] // Flat array of all cells (width * rows.length cells)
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

// ============================================================================
// NEW TYPES FOR BATCH DIFF ARCHITECTURE (Phase 1: Backward compatible)
// ============================================================================

import type { TileAreaSize, CellPosition } from "./diff"

/**
 * TileArea - placement entity (position + size + tile reference)
 * Separates placement concerns from tile data
 * This allows the same Tile to potentially exist in multiple places in the future
 */
export interface TileArea {
	position: CellPosition
	size: TileAreaSize
	tile: Tile
}

// ============================================================================
// BoardSection polymorphism
// ============================================================================

/**
 * Slide - Basic section without additional fields
 * Used for simple presentation slides
 */
export interface Slide {
	__typename: "Slide"
	id: string
	order: number
	rows: Row[]
	cells: Cell[]
}

/**
 * Page - Section with title only
 * Used for document-style pages
 */
export interface Page {
	__typename: "Page"
	id: string
	order: number
	rows: Row[]
	cells: Cell[]
	title: string
}

/**
 * Section - Full section with title and media
 * Used for rich content sections
 */
export interface Section {
	__typename: "Section"
	id: string
	order: number
	rows: Row[]
	cells: Cell[]
	title: string
	media?: string
}

/**
 * BoardSection union - polymorphic section types
 * Allows different levels of metadata for different use cases
 */
export type BoardSection = Slide | Page | Section

// ============================================================================
// Helper type guards for BoardSection
// ============================================================================

export function isSlide(section: BoardSection): section is Slide {
	return section.__typename === "Slide"
}

export function isPage(section: BoardSection): section is Page {
	return section.__typename === "Page"
}

export function isSection(section: BoardSection): section is Section {
	return section.__typename === "Section"
}
