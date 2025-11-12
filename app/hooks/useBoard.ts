/**
 * Main hook for board state management
 * Combines GraphQL operations with optimistic updates
 */

import { useMutation, useQuery, useSubscription } from "@apollo/client/react"
import { useCallback, useEffect, useState } from "react"
import {
	BOARD_UPDATED,
	type BoardUpdatedVariables,
	GET_AVAILABLE_TILES,
	GET_BOARD,
	type GetAvailableTilesVariables,
	type GetBoardVariables,
	PLACE_TILE,
	type PlaceTileVariables,
	RESIZE_TILE,
	type ResizeTileVariables,
	SWAP_TILES,
	type SwapTilesVariables,
} from "~/graphql/operations"
import type { Board, BoardOperationResult, Dimensions, Position, Tile } from "~/types/board"
import { OperationType } from "~/types/operations"
import { updateBoardCellsAfterPlacement, updateBoardCellsAfterRemoval } from "~/utils/board"
import { useOptimisticUpdates } from "./useOptimisticUpdates"

interface UseBoardOptions {
	boardId: string
	onConflict?: (board: Board, message: string) => void
}

export function useBoard({ boardId, onConflict }: UseBoardOptions) {
	const [tiles, setTiles] = useState<Tile[]>([])
	const [conflictMessage, setConflictMessage] = useState<string | null>(null)

	// GraphQL operations
	const { data: boardData, loading: loadingBoard } = useQuery<{ board: Board }, GetBoardVariables>(GET_BOARD, {
		variables: { id: boardId },
	})

	const { data: tilesData, loading: loadingTiles } = useQuery<{ availableTiles: Tile[] }, GetAvailableTilesVariables>(
		GET_AVAILABLE_TILES,
		{
			variables: { boardId },
		}
	)

	const [placeTileMutation] = useMutation<{ placeTile: BoardOperationResult }, PlaceTileVariables>(PLACE_TILE)
	const [resizeTileMutation] = useMutation<{ resizeTile: BoardOperationResult }, ResizeTileVariables>(RESIZE_TILE)
	const [swapTilesMutation] = useMutation<{ swapTiles: BoardOperationResult }, SwapTilesVariables>(SWAP_TILES)

	// Optimistic updates management
	const optimistic = useOptimisticUpdates({
		onConflict: (serverBoard, _conflictInfo) => {
			const message = "Board was updated by another user. Your changes have been rolled back."
			setConflictMessage(message)
			onConflict?.(serverBoard, message)

			// Clear message after 5 seconds
			setTimeout(() => setConflictMessage(null), 5000)
		},
		onSuccess: (_board) => {
			// Success feedback could be added here
		},
		onError: (error, operation) => {
			// biome-ignore lint/suspicious/noConsole: Error logging
			console.error("Operation failed:", operation.type, error)
		},
	})

	// Subscribe to board updates for real-time collaboration
	useSubscription<{ boardUpdated: Board }, BoardUpdatedVariables>(BOARD_UPDATED, {
		variables: { boardId },
		onData: ({ data }: { data: { data?: { boardUpdated: Board } } }) => {
			if (data.data?.boardUpdated) {
				optimistic.handleSubscriptionUpdate(data.data.boardUpdated)
			}
		},
	})

	// Initialize optimistic state when board data loads
	useEffect(() => {
		if (boardData?.board) {
			optimistic.initialize(boardData.board)
		}
	}, [boardData?.board, optimistic])

	// Update tiles state when data loads
	useEffect(() => {
		if (tilesData?.availableTiles) {
			setTiles(tilesData.availableTiles)
		}
	}, [tilesData?.availableTiles])

	/**
	 * Place a tile from TileExplorer onto the board
	 */
	const placeTile = useCallback(
		async (tileId: string, position: Position) => {
			if (!optimistic.optimisticState) {
				throw new Error("Board not loaded")
			}

			const clientRequestId = optimistic.generateRequestId()
			const expectedVersion = optimistic.optimisticState.version

			// Optimistic update function
			const applyOptimistic = (board: Board): Board => {
				// Find the tile
				const tile = tiles.find((t) => t.id === tileId)
				if (!tile) return board

				// Update tile position and boardId
				const updatedTile: Tile = {
					...tile,
					boardId,
					position,
				}

				// Update board cells
				return updateBoardCellsAfterPlacement(board, updatedTile)
			}

			// Queue the operation
			optimistic.queueOperation(
				OperationType.PLACE_TILE,
				{
					boardId,
					tileId,
					position,
					expectedVersion,
					clientRequestId,
					sequence: 0, // Will be set by queueOperation
				},
				applyOptimistic
			)

			// Send mutation to server
			try {
				const result = await placeTileMutation({
					variables: {
						input: {
							boardId,
							tileId,
							position,
							expectedVersion,
							clientRequestId,
						},
					},
				})

				const response = result.data?.placeTile

				if (!response) {
					throw new Error("No response from server")
				}

				if (response.conflict) {
					// Handle conflict
					optimistic.handleConflict(clientRequestId, response.board, response.conflict)
				} else if (response.success) {
					// Handle success
					optimistic.handleSuccess(clientRequestId, response.board)

					// Remove tile from available tiles
					setTiles((prev) => prev.filter((t) => t.id !== tileId))
				}
			} catch (error) {
				optimistic.handleError(clientRequestId, error as Error)
			}
		},
		[optimistic, tiles, boardId, placeTileMutation]
	)

	/**
	 * Resize a tile on the board
	 */
	const resizeTile = useCallback(
		async (tileId: string, newSize: Dimensions) => {
			if (!optimistic.optimisticState) {
				throw new Error("Board not loaded")
			}

			const clientRequestId = optimistic.generateRequestId()
			const expectedVersion = optimistic.optimisticState.version

			// Optimistic update function
			const applyOptimistic = (board: Board): Board => {
				// Find the tile
				const tile = tiles.find((t) => t.id === tileId)
				if (!tile || !tile.position) return board

				// Remove old tile cells
				let updatedBoard = updateBoardCellsAfterRemoval(board, tileId)

				// Update tile size
				const updatedTile: Tile = { ...tile, size: newSize }

				// Place with new size
				updatedBoard = updateBoardCellsAfterPlacement(updatedBoard, updatedTile)

				return updatedBoard
			}

			// Queue the operation
			optimistic.queueOperation(
				OperationType.RESIZE_TILE,
				{
					boardId,
					tileId,
					newSize,
					expectedVersion,
					clientRequestId,
					sequence: 0,
				},
				applyOptimistic
			)

			// Send mutation
			try {
				const result = await resizeTileMutation({
					variables: {
						input: {
							boardId,
							tileId,
							newSize,
							expectedVersion,
							clientRequestId,
						},
					},
				})

				const response = result.data?.resizeTile

				if (!response) {
					throw new Error("No response from server")
				}

				if (response.conflict) {
					optimistic.handleConflict(clientRequestId, response.board, response.conflict)
				} else if (response.success) {
					optimistic.handleSuccess(clientRequestId, response.board)
				}
			} catch (error) {
				optimistic.handleError(clientRequestId, error as Error)
			}
		},
		[optimistic, tiles, boardId, resizeTileMutation]
	)

	/**
	 * Swap two tiles on the board
	 */
	const swapTiles = useCallback(
		async (sourceTileId: string, targetTileId: string, maintainSizes: boolean) => {
			if (!optimistic.optimisticState) {
				throw new Error("Board not loaded")
			}

			const clientRequestId = optimistic.generateRequestId()
			const expectedVersion = optimistic.optimisticState.version

			// Optimistic update function
			const applyOptimistic = (board: Board): Board => {
				// This is simplified - actual swap logic would be more complex
				// TODO: Implement full swap logic with size maintenance
				return board
			}

			// Queue the operation
			optimistic.queueOperation(
				OperationType.SWAP_TILES,
				{
					boardId,
					sourceTileId,
					targetTileId,
					maintainSizes,
					expectedVersion,
					clientRequestId,
					sequence: 0,
				},
				applyOptimistic
			)

			// Send mutation
			try {
				const result = await swapTilesMutation({
					variables: {
						input: {
							boardId,
							sourceTileId,
							targetTileId,
							maintainSizes,
							expectedVersion,
							clientRequestId,
						},
					},
				})

				const response = result.data?.swapTiles

				if (!response) {
					throw new Error("No response from server")
				}

				if (response.conflict) {
					optimistic.handleConflict(clientRequestId, response.board, response.conflict)
				} else if (response.success) {
					optimistic.handleSuccess(clientRequestId, response.board)
				}
			} catch (error) {
				optimistic.handleError(clientRequestId, error as Error)
			}
		},
		[optimistic, boardId, swapTilesMutation]
	)

	return {
		// State
		board: optimistic.optimisticState,
		serverBoard: optimistic.serverState,
		tiles,
		loading: loadingBoard || loadingTiles,
		hasPendingOperations: optimistic.hasPending,
		conflictMessage,

		// Actions
		placeTile,
		resizeTile,
		swapTiles,
		clearConflictMessage: () => setConflictMessage(null),
	}
}
