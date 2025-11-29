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
	stripTypename,
} from "~/utils/diff"
import { GET_IMPRINT, APPLY_DIFF } from "~/graphql/operations"
import type { Imprint } from "~/types/board"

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

	// Fetch imprint (board + pool in one query)
	const {
		data: imprintData,
		loading,
		error,
	} = useQuery<{ imprint: Imprint }>(GET_IMPRINT, {
		variables: { id: boardId },
		fetchPolicy: "network-only",
	})

	// Create a default empty board for initial load
	const defaultBoard: Board = {
		id: boardId,
		version: 0,
		width: 4,
		height: 3,
		cells: [],
		updatedAt: new Date().toISOString(),
		updatedBy: "system",
	}

	// History management with undo/redo
	const historyManager = useHistory({
		initialBoard: imprintData?.imprint.board || defaultBoard,
		tiles: imprintData?.imprint.pool || [],
	})

	// React 19's useOptimistic for immediate UI updates
	const [optimisticBoard, addOptimisticUpdate] = useOptimistic(
		historyManager.board,
		(currentBoard: Board, diff: TileDiff) => {
			try {
				return applyDiff(currentBoard, diff, imprintData?.imprint.pool || [])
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
							imprintId: boardId,
							version: historyManager.board.version,
							diff: {
								tileId: diff.tileId,
								before: stripTypename(diff.before),
								after: stripTypename(diff.after),
								timestamp: diff.timestamp,
								operationType: diff.operationType,
							},
							clientRequestId,
						},
					},
				})

				const result = (response.data as any)?.applyDiff as
					| { ok: true; latestVersion: number; latestImprint: Imprint }
					| { ok: false; latestImprint: Imprint; latestHistory: TileDiff[]; latestVersion: number }
					| undefined

				if (result?.ok) {
					// Success: Sync board with server state (which already has diff applied)
					historyManager.syncBoard(result.latestImprint.board)
					// Add diff to history WITHOUT re-applying it to the board
					historyManager.addDiffToHistory(diff)
				} else {
					// Conflict: Accept server's Imprint (board + pool)
					const message = "Board was modified by another user. Your changes have been reverted."
					setConflictMessage(message)

					if (result?.latestImprint) {
						historyManager.resetHistory(result.latestImprint.board, result.latestHistory || [])
						onConflict?.(result.latestImprint.board, result.latestHistory || [])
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
			const tile = imprintData?.imprint.pool.find((t) => t.id === tileId)
			if (!tile) {
				console.error(`Tile ${tileId} not found in pool`)
				return
			}

			const diff = createPlaceTileDiff(tile, position, boardId)
			await executeDiff(diff)
		},
		[boardId, imprintData, executeDiff]
	)

	/**
	 * Resize a tile at its current position
	 */
	const resizeTile = useCallback(
		async (tileId: string, newSize: Dimensions) => {
			// Find the tile from board cells (tiles are now embedded in cells)
			const placedTile = historyManager.board.cells.find((cell) => cell.tile?.id === tileId)?.tile

			if (!placedTile) {
				console.error(`Tile ${tileId} not found on board`)
				return
			}

			const diff = createResizeTileDiff(placedTile, newSize)
			await executeDiff(diff)
		},
		[historyManager.board, executeDiff]
	)

	/**
	 * Undo the last operation
	 * Updates local history first, then syncs with server
	 */
	const undo = useCallback(async () => {
		if (historyManager.history.past.length === 0) {
			console.warn("Cannot undo: no operations in history")
			return
		}

		// Get the last diff from history
		const lastDiff = historyManager.history.past[historyManager.history.past.length - 1]

		// Create inverted diff (swap before/after)
		const invertedDiff: TileDiff = {
			...lastDiff,
			before: lastDiff.after,
			after: lastDiff.before,
			timestamp: Date.now(),
		}

		const clientRequestId = generateRequestId()

		// Update local history first (optimistic)
		historyManager.undo()

		try {
			// Send inverted diff to server
			const response = await applyDiffMutation({
				variables: {
					input: {
						imprintId: boardId,
						version: historyManager.board.version,
						diff: {
							tileId: invertedDiff.tileId,
							before: stripTypename(invertedDiff.before),
							after: stripTypename(invertedDiff.after),
							timestamp: invertedDiff.timestamp,
							operationType: invertedDiff.operationType,
						},
						clientRequestId,
					},
				},
			})

			const result = (response.data as any)?.applyDiff as
				| { ok: true; latestVersion: number; latestImprint: Imprint }
				| { ok: false; latestImprint: Imprint; latestHistory: TileDiff[]; latestVersion: number }
				| undefined

			if (result?.ok) {
				// Success: Just sync board version (history already updated)
				historyManager.syncBoard(result.latestImprint.board)
			} else {
				// Conflict: Reset to server's Imprint and history
				const message = "Board was modified by another user. Undo operation reverted."
				setConflictMessage(message)

				if (result?.latestImprint) {
					historyManager.resetHistory(result.latestImprint.board, result.latestHistory || [])
					onConflict?.(result.latestImprint.board, result.latestHistory || [])
				}

				setTimeout(() => setConflictMessage(null), 5000)
			}
		} catch (error) {
			console.error("Failed to undo:", error)
			// On error, redo locally to restore state
			historyManager.redo()
			setConflictMessage("Failed to undo. Please try again.")
			setTimeout(() => setConflictMessage(null), 5000)
		}
	}, [boardId, historyManager, applyDiffMutation, onConflict])

	/**
	 * Redo the last undone operation
	 * Updates local history first, then syncs with server
	 */
	const redo = useCallback(async () => {
		if (historyManager.history.future.length === 0) {
			console.warn("Cannot redo: no operations to redo")
			return
		}

		// Get the next diff from future stack
		const nextDiff = historyManager.history.future[0]
		const clientRequestId = generateRequestId()

		// Update local history first (optimistic)
		historyManager.redo()

		try {
			// Send the diff to server
			const response = await applyDiffMutation({
				variables: {
					input: {
						imprintId: boardId,
						version: historyManager.board.version,
						diff: {
							tileId: nextDiff.tileId,
							before: stripTypename(nextDiff.before),
							after: stripTypename(nextDiff.after),
							timestamp: nextDiff.timestamp,
							operationType: nextDiff.operationType,
						},
						clientRequestId,
					},
				},
			})

			const result = (response.data as any)?.applyDiff as
				| { ok: true; latestVersion: number; latestImprint: Imprint }
				| { ok: false; latestImprint: Imprint; latestHistory: TileDiff[]; latestVersion: number }
				| undefined

			if (result?.ok) {
				// Success: Just sync board version (history already updated)
				historyManager.syncBoard(result.latestImprint.board)
			} else {
				// Conflict: Reset to server's Imprint and history
				const message = "Board was modified by another user. Redo operation reverted."
				setConflictMessage(message)

				if (result?.latestImprint) {
					historyManager.resetHistory(result.latestImprint.board, result.latestHistory || [])
					onConflict?.(result.latestImprint.board, result.latestHistory || [])
				}

				setTimeout(() => setConflictMessage(null), 5000)
			}
		} catch (error) {
			console.error("Failed to redo:", error)
			// On error, undo locally to restore state
			historyManager.undo()
			setConflictMessage("Failed to redo. Please try again.")
			setTimeout(() => setConflictMessage(null), 5000)
		}
	}, [boardId, historyManager, applyDiffMutation, onConflict])

	return {
		// State
		board: optimisticBoard,
		serverBoard: historyManager.board,
		pool: imprintData?.imprint.pool || [],
		loading,
		error,
		isPending: isPending || mutationLoading,
		conflictMessage,

		// Operations
		placeTile,
		resizeTile,

		// Undo/Redo
		undo,
		redo,
		canUndo: historyManager.canUndo,
		canRedo: historyManager.canRedo,
	}
}
