/**
 * Main board hook using React 19's useOptimistic for optimistic UI updates
 * Replaces the old useBoard.ts with diff-based approach
 */

import { useOptimistic, useCallback, useState, useTransition } from "react"
import { useMutation, useQuery } from "@apollo/client/react"
import type { Board, Tile, Position, Dimensions } from "~/types/board"
import type { TileDiff } from "~/types/diff"
import { useHistory } from "./useHistory"
import {
	createPlaceTileDiff,
	createResizeTileDiff,
	applyDiff,
	generateRequestId,
} from "~/utils/diff"
import { GET_BOARD, GET_AVAILABLE_TILES, APPLY_DIFF } from "~/graphql/operations"

interface UseBoardDiffOptions {
	boardId: string
	onConflict?: (serverBoard: Board, serverHistory: TileDiff[]) => void
}

/**
 * Hook for managing board state with diff-based optimistic updates
 *
 * Features:
 * - React 19's useOptimistic for immediate UI updates
 * - Diff-based history for undo/redo
 * - Simple conflict resolution (accept server state)
 * - No subscriptions (HTTP-only)
 *
 * @param options.boardId - ID of the board to manage
 * @param options.onConflict - Callback when server rejects optimistic update
 * @returns Board state and operations
 */
export function useBoardDiff({ boardId, onConflict }: UseBoardDiffOptions) {
	const [isPending, startTransition] = useTransition()
	const [conflictMessage, setConflictMessage] = useState<string | null>(null)

	// Fetch initial board state
	const {
		data: boardData,
		loading: loadingBoard,
		error: boardError,
	} = useQuery<{ board: Board }>(GET_BOARD, {
		variables: { id: boardId },
		fetchPolicy: "network-only", // Always fetch fresh data
	})

	// Fetch available tiles
	const {
		data: tilesData,
		loading: loadingTiles,
		error: tilesError,
	} = useQuery<{ availableTiles: Tile[] }>(GET_AVAILABLE_TILES, {
		variables: { boardId },
		fetchPolicy: "network-only",
	})

	// History management with undo/redo
	const historyManager = useHistory({
		initialBoard: boardData?.board || ({} as Board),
		tiles: tilesData?.availableTiles || [],
	})

	// React 19's useOptimistic for immediate UI updates
	const [optimisticBoard, addOptimisticUpdate] = useOptimistic(
		historyManager.board,
		(currentBoard: Board, diff: TileDiff) => {
			try {
				return applyDiff(currentBoard, diff, tilesData?.availableTiles || [])
			} catch (error) {
				console.error("Failed to apply optimistic diff:", error)
				return currentBoard
			}
		}
	)

	// Mutation for applying diffs
	const [applyDiffMutation, { loading: mutationLoading }] = useMutation(APPLY_DIFF)

	/**
	 * Execute a diff operation with optimistic update
	 * Handles success and conflict scenarios
	 */
	const executeDiff = useCallback(
		async (diff: TileDiff) => {
			const clientRequestId = generateRequestId()

			// Apply optimistic update immediately
			startTransition(() => {
				addOptimisticUpdate(diff)
			})

			try {
				// Send to server
				const response = await applyDiffMutation({
					variables: {
						input: {
							boardId,
							version: historyManager.board.version,
							diff: {
								tileId: diff.tileId,
								before: diff.before,
								after: diff.after,
								timestamp: diff.timestamp,
								operationType: diff.operationType,
							},
							clientRequestId,
						},
					},
				})

				const result = (response.data as any)?.applyDiff as
					| { ok: true; latestVersion: number }
					| { ok: false; latestState: Board; latestHistory: TileDiff[]; latestVersion: number }
					| undefined

				if (result?.ok) {
					// Success: Add diff to history and sync version
					historyManager.addDiff(diff)
					historyManager.syncBoard({
						...historyManager.board,
						version: result.latestVersion,
					})
				} else {
					// Conflict: Accept server state and history
					const message = "Board was modified by another user. Your changes have been reverted."
					setConflictMessage(message)

					if (result?.latestState) {
						historyManager.resetHistory(result.latestState, result.latestHistory || [])
						onConflict?.(result.latestState, result.latestHistory || [])
					}

					// Auto-dismiss conflict message after 5 seconds
					setTimeout(() => setConflictMessage(null), 5000)
				}
			} catch (error) {
				console.error("Failed to apply diff:", error)
				// On error, optimistic update will automatically revert
				setConflictMessage("Failed to apply changes. Please try again.")
				setTimeout(() => setConflictMessage(null), 5000)
			}
		},
		[boardId, historyManager, applyDiffMutation, addOptimisticUpdate, onConflict]
	)

	/**
	 * Place a tile from TileExplorer onto the board
	 */
	const placeTile = useCallback(
		async (tileId: string, position: Position) => {
			const tile = tilesData?.availableTiles.find((t) => t.id === tileId)
			if (!tile) {
				console.error(`Tile ${tileId} not found in available tiles`)
				return
			}

			const diff = createPlaceTileDiff(tile, position, boardId)
			await executeDiff(diff)
		},
		[boardId, tilesData, executeDiff]
	)

	/**
	 * Resize a tile at its current position
	 */
	const resizeTile = useCallback(
		async (tileId: string, newSize: Dimensions) => {
			// Find the tile (check both placed tiles and available tiles)
			const placedTile = tilesData?.availableTiles.find((t) => t.id === tileId && t.boardId === boardId)

			if (!placedTile) {
				console.error(`Tile ${tileId} not found or not placed on board`)
				return
			}

			const diff = createResizeTileDiff(placedTile, newSize)
			await executeDiff(diff)
		},
		[boardId, tilesData, executeDiff]
	)

	// Determine overall loading state
	const loading = loadingBoard || loadingTiles

	// Determine if there's an error
	const error = boardError || tilesError

	return {
		// State
		board: optimisticBoard,
		serverBoard: historyManager.board,
		tiles: tilesData?.availableTiles || [],
		loading,
		error,
		isPending: isPending || mutationLoading,
		conflictMessage,

		// Operations
		placeTile,
		resizeTile,

		// Undo/Redo
		undo: historyManager.undo,
		redo: historyManager.redo,
		canUndo: historyManager.canUndo,
		canRedo: historyManager.canRedo,
	}
}
