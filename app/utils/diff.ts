/**
 * Diff engine for applying and creating tile diffs
 * Core logic for the diff-based board state management
 */

import type { Board, Tile, Position, Dimensions } from "~/types/board"
import type { TileDiff } from "~/types/diff"
import {
	updateBoardCellsAfterPlacement,
	updateBoardCellsAfterRemoval,
	expandBoardHeight,
	needsHeightExpansion,
	calculateRequiredHeight,
} from "./board"

/**
 * Apply a diff to a board state
 * Returns new board with diff applied
 *
 * Handles three operation types:
 * - Insert: before=null, after=present (place new tile)
 * - Delete: before=present, after=null (remove tile)
 * - Update: before=present, after=present (resize/move tile)
 *
 * @param board - Current board state
 * @param diff - Diff to apply
 * @param tiles - All available tiles (needed to construct full tile objects)
 * @returns New board state with diff applied
 */
export function applyDiff(board: Board, diff: TileDiff, tiles: Tile[]): Board {
	// Handle delete operation
	if (diff.after === null) {
		return updateBoardCellsAfterRemoval(board, diff.tileId)
	}

	// Handle insert operation
	if (diff.before === null) {
		const tileToInsert: Tile = {
			id: diff.tileId,
			...(diff.after as Partial<Tile>),
		} as Tile

		// Check if board needs height expansion
		if (tileToInsert.position) {
			const requiredHeight = calculateRequiredHeight(tileToInsert.position, tileToInsert.size)
			if (requiredHeight > board.height) {
				board = expandBoardHeight(board, requiredHeight)
			}
		}

		return updateBoardCellsAfterPlacement(board, tileToInsert)
	}

	// Handle update operation (resize or move)
	// First remove the tile from its old position
	let updatedBoard = updateBoardCellsAfterRemoval(board, diff.tileId)

	// Find the current tile to get full data
	const currentTile = tiles.find((t) => t.id === diff.tileId)
	if (!currentTile) {
		console.warn(`Tile ${diff.tileId} not found in tiles array`)
		return board
	}

	// Merge the after state with current tile
	const updatedTile: Tile = {
		...currentTile,
		...(diff.after as Partial<Tile>),
	}

	// Check if board needs height expansion
	if (updatedTile.position) {
		const requiredHeight = calculateRequiredHeight(updatedTile.position, updatedTile.size)
		if (requiredHeight > updatedBoard.height) {
			updatedBoard = expandBoardHeight(updatedBoard, requiredHeight)
		}
	}

	// Place the tile at its new position/size
	return updateBoardCellsAfterPlacement(updatedBoard, updatedTile)
}

/**
 * Invert a diff for undo operation
 * Swaps before and after states
 *
 * @param diff - Original diff to invert
 * @returns Inverted diff
 */
export function invertDiff(diff: TileDiff): TileDiff {
	return {
		...diff,
		before: diff.after,
		after: diff.before,
		timestamp: Date.now(), // Update timestamp to current time
	}
}

/**
 * Create a diff for placing a tile from TileExplorer onto the board
 *
 * @param tile - Tile being placed
 * @param position - Position where tile is being placed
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
				y: position.y,
			},
			size: {
				width: tile.size.width,
				height: tile.size.height,
			},
		},
		timestamp: Date.now(),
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
				y: tile.position.y,
			},
		},
		after: {
			size: {
				width: newSize.width,
				height: newSize.height,
			},
			position: {
				x: tile.position.x,
				y: tile.position.y,
			},
		},
		timestamp: Date.now(),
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
				y: tile.position.y,
			},
			size: {
				width: tile.size.width,
				height: tile.size.height,
			},
		},
		after: null, // null = delete operation
		timestamp: Date.now(),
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
					y: tile1.position.y,
				},
				size: {
					width: tile1.size.width,
					height: tile1.size.height,
				},
			},
			after: {
				position: {
					x: tile2.position.x,
					y: tile2.position.y,
				},
				size: {
					width: tile1.size.width,
					height: tile1.size.height,
				},
			},
			timestamp: Date.now(),
			operationType: "SWAP_TILES",
		},
		{
			tileId: tile2.id,
			before: {
				position: {
					x: tile2.position.x,
					y: tile2.position.y,
				},
				size: {
					width: tile2.size.width,
					height: tile2.size.height,
				},
			},
			after: {
				position: {
					x: tile1.position.x,
					y: tile1.position.y,
				},
				size: {
					width: tile2.size.width,
					height: tile2.size.height,
				},
			},
			timestamp: Date.now(),
			operationType: "SWAP_TILES",
		},
	]
}

/**
 * Generate a unique client request ID for idempotency
 *
 * @returns Unique request ID in format: timestamp-randomString
 */
export function generateRequestId(): string {
	return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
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
