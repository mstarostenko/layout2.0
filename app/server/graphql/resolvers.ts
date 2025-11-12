/**
 * GraphQL resolvers for Board system
 * Implements queries, mutations, and subscriptions
 */

import { PubSub } from "graphql-subscriptions"
import type { Board, BoardOperationResult } from "~/types/board"
import {
	canPlaceTile,
	clearCellsForTile,
	expandBoardIfNeeded,
	getAvailableTiles,
	getBoard,
	getTile,
	updateBoard,
	updateCellsAfterPlacement,
	updateTile,
} from "./store"

// PubSub instance for subscriptions
const pubsub = new PubSub()

// Subscription topics
const BOARD_UPDATED = "BOARD_UPDATED"

/**
 * Context type for resolvers
 */
interface Context {
	userId?: string // Can be extracted from auth headers
}

/**
 * Query resolvers
 */
const Query = {
	/**
	 * Get board by ID
	 */
	board: (_parent: unknown, { id }: { id: string }) => {
		return getBoard(id)
	},

	/**
	 * Get available tiles for a board
	 */
	availableTiles: (_parent: unknown, { boardId }: { boardId: string }) => {
		return getAvailableTiles(boardId)
	},
}

/**
 * Mutation resolvers
 */
const Mutation = {
	/**
	 * Place a tile from TileExplorer onto the board
	 */
	placeTile: (
		_parent: unknown,
		{
			input,
		}: {
			input: {
				boardId: string
				tileId: string
				position: { x: number; y: number }
				expectedVersion: number
				clientRequestId: string
			}
		},
		context: Context
	): BoardOperationResult => {
		const { boardId, tileId, position, expectedVersion } = input
		const userId = context.userId || "anonymous"

		// Get board and tile
		let board = getBoard(boardId)
		const tile = getTile(tileId)

		if (!board) {
			throw new Error(`Board ${boardId} not found`)
		}

		if (!tile) {
			throw new Error(`Tile ${tileId} not found`)
		}

		// Check version for conflict
		if (board.version !== expectedVersion) {
			return {
				success: false,
				board,
				conflict: {
					expectedVersion,
					actualVersion: board.version,
					conflictingOperation: "placeTile",
					updatedBy: board.updatedBy,
				},
				appliedVersion: board.version,
			}
		}

		// Check if tile is already on a board
		if (tile.boardId !== null && tile.boardId !== boardId) {
			throw new Error(`Tile ${tileId} is already placed on another board`)
		}

		// Calculate required height
		const requiredHeight = position.y + tile.size.height
		if (requiredHeight > board.height) {
			board = expandBoardIfNeeded(board, requiredHeight)
		}

		// Check if position is valid
		if (!canPlaceTile(board, position, tile.size)) {
			throw new Error(`Cannot place tile at position (${position.x}, ${position.y})`)
		}

		// Update tile
		const updatedTile = {
			...tile,
			boardId,
			position,
		}
		updateTile(updatedTile)

		// Update board cells
		board = updateCellsAfterPlacement(board, updatedTile)
		board.updatedBy = userId
		board = updateBoard(board)

		// Publish update for subscriptions
		pubsub.publish(BOARD_UPDATED, {
			boardUpdated: board,
			boardId,
		})

		return {
			success: true,
			board,
			conflict: null,
			appliedVersion: board.version,
		}
	},

	/**
	 * Resize a tile on the board
	 */
	resizeTile: (
		_parent: unknown,
		{
			input,
		}: {
			input: {
				boardId: string
				tileId: string
				newSize: { width: number; height: number }
				expectedVersion: number
				clientRequestId: string
			}
		},
		context: Context
	): BoardOperationResult => {
		const { boardId, tileId, newSize, expectedVersion } = input
		const userId = context.userId || "anonymous"

		// Get board and tile
		let board = getBoard(boardId)
		const tile = getTile(tileId)

		if (!board) {
			throw new Error(`Board ${boardId} not found`)
		}

		if (!tile) {
			throw new Error(`Tile ${tileId} not found`)
		}

		// Check version for conflict
		if (board.version !== expectedVersion) {
			return {
				success: false,
				board,
				conflict: {
					expectedVersion,
					actualVersion: board.version,
					conflictingOperation: "resizeTile",
					updatedBy: board.updatedBy,
				},
				appliedVersion: board.version,
			}
		}

		// Check if tile is on this board
		if (tile.boardId !== boardId) {
			throw new Error(`Tile ${tileId} is not on board ${boardId}`)
		}

		if (!tile.position) {
			throw new Error(`Tile ${tileId} does not have a position`)
		}

		// Validate size
		if (newSize.width < 1 || newSize.width > 3 || newSize.height < 1 || newSize.height > 3) {
			throw new Error("Tile size must be between 1x1 and 3x3")
		}

		// Calculate required height
		const requiredHeight = tile.position.y + newSize.height
		if (requiredHeight > board.height) {
			board = expandBoardIfNeeded(board, requiredHeight)
		}

		// Clear old cells
		board = clearCellsForTile(board, tileId)

		// Check if new size fits
		if (!canPlaceTile(board, tile.position, newSize, tileId)) {
			// Restore old cells
			board = updateCellsAfterPlacement(board, tile)
			throw new Error(`Cannot resize tile to ${newSize.width}x${newSize.height} at current position`)
		}

		// Update tile size
		const updatedTile = {
			...tile,
			size: {
				width: newSize.width as 1 | 2 | 3,
				height: newSize.height as 1 | 2 | 3,
			},
		}
		updateTile(updatedTile)

		// Update board cells with new size
		board = updateCellsAfterPlacement(board, updatedTile)
		board.version += 1
		board.updatedBy = userId
		board = updateBoard(board)

		// Publish update
		pubsub.publish(BOARD_UPDATED, {
			boardUpdated: board,
			boardId,
		})

		return {
			success: true,
			board,
			conflict: null,
			appliedVersion: board.version,
		}
	},

	/**
	 * Swap two tiles on the board
	 * TODO: Implement full swap logic with size maintenance
	 */
	swapTiles: (
		_parent: unknown,
		{
			input,
		}: {
			input: {
				boardId: string
				sourceTileId: string
				targetTileId: string
				maintainSizes: boolean
				expectedVersion: number
				clientRequestId: string
			}
		},
		context: Context
	): BoardOperationResult => {
		const { boardId, sourceTileId, targetTileId, maintainSizes, expectedVersion } = input
		const userId = context.userId || "anonymous"

		// Get board and tiles
		const board = getBoard(boardId)
		const sourceTile = getTile(sourceTileId)
		const targetTile = getTile(targetTileId)

		if (!board) {
			throw new Error(`Board ${boardId} not found`)
		}

		if (!sourceTile || !targetTile) {
			throw new Error("Source or target tile not found")
		}

		// Check version for conflict
		if (board.version !== expectedVersion) {
			return {
				success: false,
				board,
				conflict: {
					expectedVersion,
					actualVersion: board.version,
					conflictingOperation: "swapTiles",
					updatedBy: board.updatedBy,
				},
				appliedVersion: board.version,
			}
		}

		// Check if tiles are on this board
		if (sourceTile.boardId !== boardId || targetTile.boardId !== boardId) {
			throw new Error("Both tiles must be on the same board")
		}

		if (!sourceTile.position || !targetTile.position) {
			throw new Error("Both tiles must have positions")
		}

		// TODO: Implement full swap logic
		// For now, just return success with unchanged board
		// This would need to:
		// 1. Clear both tiles from board
		// 2. If maintainSizes: check area compatibility
		// 3. Swap positions (and sizes if not maintaining)
		// 4. Update board cells

		throw new Error("swapTiles is not fully implemented yet")
	},
}

/**
 * Subscription resolvers
 */
const Subscription = {
	/**
	 * Subscribe to board updates
	 */
	boardUpdated: {
		subscribe: (_parent: unknown, { boardId }: { boardId: string }) => {
			return pubsub.asyncIterableIterator([BOARD_UPDATED])
		},
		resolve: (payload: { boardUpdated: Board; boardId: string }, args: { boardId: string }) => {
			// Only send updates for the subscribed board
			if (payload.boardId === args.boardId) {
				return payload.boardUpdated
			}
			return null
		},
	},
}

/**
 * Export resolvers
 */
export const resolvers = {
	Query,
	Mutation,
	Subscription,
}

/**
 * Export pubsub for testing
 */
export { pubsub }
