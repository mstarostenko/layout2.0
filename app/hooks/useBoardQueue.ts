/**
 * Board hook with operation queue for sequential execution and conflict resolution
 * Uses React 19's useOptimistic for instant UI updates
 * Processes operations one at a time to prevent race conditions
 */

import React, { useEffect, useState, useTransition, useRef } from "react"
import { useLoaderData } from "react-router"
import type { Board, Dimensions, Imprint, Position, Tile } from "~/types/board"
import type { TileDiff } from "~/types/diff"
import type { loader } from "~/routes/board.$boardId"
import { useHistory } from "./useHistory"
import {
	applyDiff,
	createPlaceTileDiff,
	createResizeTileDiff,
	stripTypename,
} from "~/utils/diff"
import { graphqlRequest } from "~/server/graphql"
import { APPLY_DIFF_MUTATION } from "~/graphql/queries"

/* ============================================================================
   TYPES
============================================================================ */

/**
 * Queued operation in the queue
 * Each operation has a unique ID and tracks its status
 */
interface QueuedOperation {
	id: string // crypto.randomUUID()
	diff: TileDiff // The actual operation
	status: "PENDING" | "PROCESSING" | "SUCCESS" | "FAILED"
	createdAt: number // Timestamp for debugging
	source: "USER" | "UNDO" | "REDO" // Source of operation (for history management)
}

/**
 * Hook options
 */
interface UseBoardQueueOptions {
	boardId: string
	onConflict?: (serverBoard: Board, serverHistory: TileDiff[]) => void
}

/* ============================================================================
   HELPER FUNCTIONS
============================================================================ */

/**
 * Apply a diff to an imprint (board + pool)
 * Updates both the board state and the pool based on operation type
 *
 * @param imprint - Current imprint state
 * @param diff - Diff to apply
 * @returns New imprint with diff applied
 */
function applyDiffToImprint(imprint: Imprint, diff: TileDiff): Imprint {
	// biome-ignore lint/suspicious/noConsole: Debug logging
	console.log("🔄 Applying optimistic diff:", diff.operationType, diff.tileId, "before:", diff.before?.boardId, "after:", diff.after?.boardId)

	// Update pool based on before/after state (same logic as applyDiff)
	// The operationType field is descriptive, but before/after null values determine behavior
	let newPool = imprint.pool

	if (diff.after === null) {
		// Delete operation: tile removed from board, add back to pool
		// Get tile info from diff.before (has all the data)
		const tile: Tile = {
			id: diff.tileId,
			boardId: null,
			position: null,
			size: diff.before?.size as any,
		}
		newPool = [...imprint.pool, tile]
		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("✅ Added tile back to pool (after=null), new pool size:", newPool.length)
	} else if (diff.before === null) {
		// Insert operation: tile added to board, remove from pool
		newPool = imprint.pool.filter((t) => t.id !== diff.tileId)
		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("✅ Removed tile from pool (before=null), new pool size:", newPool.length)
	}
	// Update operations (resize/move) don't affect pool

	// Apply diff to board (use newPool for lookups)
	const newBoard = applyDiff(imprint.board, diff, newPool)

	const result = {
		...imprint,
		board: newBoard,
		pool: newPool,
	}

	// biome-ignore lint/suspicious/noConsole: Debug logging
	console.log("✅ Optimistic update complete, board cells:", newBoard.cells.filter(c => c.tile).length, "pool:", newPool.length)

	return result
}

/* ============================================================================
   MAIN HOOK
============================================================================ */

/**
 * Hook for managing board state with operation queue
 *
 * Features:
 * - React 19's useOptimistic for immediate UI updates
 * - Sequential operation execution (one at a time)
 * - Conflict resolution (clear entire queue on conflict)
 * - Diff-based history for undo/redo
 *
 * @param options.boardId - ID of the board to manage
 * @param options.onConflict - Callback when server rejects optimistic update
 * @returns Board state and operations
 */
export function useBoardQueue({ boardId, onConflict }: UseBoardQueueOptions) {
	// Get data from loader (server-side fetched)
	const loaderData = useLoaderData<typeof loader>()

	// Server state (source of truth)
	const [imprint, setImprint] = useState<Imprint>(loaderData.imprint)

	// Operation queue (FIFO)
	const [queue, setQueue] = useState<QueuedOperation[]>([])

	// Processing flag (prevents concurrent processing)
	const [isProcessing, setIsProcessing] = useState(false)

	// Conflict message for UI
	const [conflictMessage, setConflictMessage] = useState<string | null>(null)

	// useTransition for wrapping optimistic updates
	const [isPending, startTransition] = useTransition()

	// Sync with loader data when it changes (page navigation, etc)
	useEffect(() => {
		setImprint(loaderData.imprint)
	}, [loaderData.imprint])

	// Compute optimistic state by applying all pending queue diffs
	// This runs on every render when queue changes
	const optimisticImprint = React.useMemo(() => {
		const pendingDiffs = queue
			.filter((op) => op.status === "PENDING" || op.status === "PROCESSING")
			.map((op) => op.diff)

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("🔮 Computing optimistic state with", pendingDiffs.length, "pending diffs")

		let result = imprint
		for (const diff of pendingDiffs) {
			result = applyDiffToImprint(result, diff)
		}

		return result
	}, [imprint, queue])

	// History management with undo/redo
	// Note: We use ALL tiles (both in pool and on board) for applyDiff
	// We need to combine pool with tiles currently on board
	const allTiles = [
		...optimisticImprint.pool,
		...optimisticImprint.board.cells.filter((c) => c.tile).map((c) => c.tile as Tile),
	]

	const historyManager = useHistory({
		initialBoard: imprint.board,
		tiles: allTiles,
	})

	// Keep a ref to the latest historyManager to avoid stale closures in async operations
	const historyManagerRef = useRef(historyManager)
	useEffect(() => {
		historyManagerRef.current = historyManager
	})

	/* ========================================================================
	   QUEUE PROCESSOR
	======================================================================== */

	/**
	 * Queue processor - runs whenever queue or isProcessing changes
	 * Picks up the first PENDING operation and processes it
	 */
	useEffect(() => {
		const pendingOps = queue.filter((op) => op.status === "PENDING")

		// Don't process if already processing or no pending ops
		if (isProcessing || pendingOps.length === 0) {
			return
		}

		// Process first pending operation
		processOperation(pendingOps[0])
	}, [queue, isProcessing])

	/* ========================================================================
	   PROCESS OPERATION
	======================================================================== */

	/**
	 * Process a single operation from the queue
	 * Sends GraphQL mutation and handles success/conflict
	 *
	 * @param operation - Operation to process
	 */
	const processOperation = async (operation: QueuedOperation) => {
		setIsProcessing(true)

		// Mark operation as PROCESSING in queue
		setQueue((prev) =>
			prev.map((op) =>
				op.id === operation.id ? { ...op, status: "PROCESSING" as const } : op
			)
		)

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("🔧 Processing operation:", operation.diff.operationType, operation.diff.tileId, "with version:", imprint.board.version)

		try {
			// Artificial delay for testing (keep for demo purposes)
			const ARTIFICIAL_DELAY_MS = 2000
			if (ARTIFICIAL_DELAY_MS > 0) {
				// biome-ignore lint/suspicious/noConsole: Demo logging
				console.log(`⏱️  Simulating ${ARTIFICIAL_DELAY_MS}ms network delay...`)
				await new Promise((resolve) => setTimeout(resolve, ARTIFICIAL_DELAY_MS))
			}

			// Call server via GraphQL
			const response = await graphqlRequest<{ applyDiff: any }>(APPLY_DIFF_MUTATION, {
				input: {
					imprintId: boardId,
					version: imprint.board.version, // ⚠️ CRITICAL: Use server version!
					diff: {
						tileId: operation.diff.tileId,
						before: stripTypename(operation.diff.before),
						after: stripTypename(operation.diff.after),
						operationType: operation.diff.operationType,
					},
				},
			})

			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("📡 Server response:", response.applyDiff.ok ? "SUCCESS" : "CONFLICT/FAILURE", response.applyDiff)

			// SUCCESS PATH
			if (response.applyDiff.ok) {
				// biome-ignore lint/suspicious/noConsole: Debug logging
				console.log("✅ Operation succeeded, new version:", response.applyDiff.latestImprint.board.version, "source:", operation.source)

				// Check if operation is still in queue (might have been cancelled by user)
				setQueue((prev) => {
					const stillInQueue = prev.some((op) => op.id === operation.id)

					if (!stillInQueue) {
						// Operation was cancelled while in flight, ignore the response
						// biome-ignore lint/suspicious/noConsole: Debug logging
						console.log("⏹️  Operation was cancelled, ignoring server response")
						setIsProcessing(false)
						return prev
					}

					// Operation still in queue, apply the response
					// Update server state with new version
					// This will trigger useEffect in useHistory to update present board
					setImprint(response.applyDiff.latestImprint)

					// History was already updated when operation was enqueued
					// No need to add to history again here

					// Allow next operation
					setIsProcessing(false)

					// Remove from queue
					return prev.filter((op) => op.id !== operation.id)
				})
			} else {
				// CONFLICT/FAILURE PATH (ok: false)
				// biome-ignore lint/suspicious/noConsole: Debug logging
				console.log("⚠️ Operation failed (ok: false), checking for latestImprint...")

				// Check if server provided latestImprint (conflict case)
				if (response.applyDiff.latestImprint) {
					// biome-ignore lint/suspicious/noConsole: Debug logging
					console.log("🔄 Conflict detected, resetting to server state")

					handleConflict({
						latestImprint: response.applyDiff.latestImprint,
						latestHistory: response.applyDiff.latestHistory || []
					})
				} else {
					// Other failure without latestImprint
					// biome-ignore lint/suspicious/noConsole: Development debugging
					console.error("❌ Operation failed without latestImprint:", response.applyDiff)

					// Clear queue and allow retry
					setQueue([])
					setIsProcessing(false)
				}
			}
		} catch (error: any) {
			// EXCEPTION PATH (network error, GraphQL error, etc)
			// biome-ignore lint/suspicious/noConsole: Development debugging
			console.error("💥 Exception during operation:", error)

			// Check if error contains conflict info
			if (error.response?.errors?.[0]?.extensions?.latestImprint) {
				// biome-ignore lint/suspicious/noConsole: Debug logging
				console.log("🔄 Conflict in exception, resetting to server state")

				handleConflict(error.response.errors[0].extensions)
			} else {
				// Other errors - clear queue and reset
				// biome-ignore lint/suspicious/noConsole: Development debugging
				console.error("❌ Unhandled error, clearing queue")

				setQueue([])
				setIsProcessing(false)
			}
		}
	}

	/* ========================================================================
	   CONFLICT RESOLUTION
	======================================================================== */

	/**
	 * Handle conflict when server rejects operation
	 * Clears ENTIRE queue and resets to server state
	 *
	 * @param extensions - Error extensions from GraphQL response
	 */
	const handleConflict = (extensions: any) => {
		const latestImprint = extensions.latestImprint
		const latestHistory = extensions.latestHistory || []

		// Clear ENTIRE queue ⚠️ This is the key difference!
		setQueue([])

		// Reset to server state
		setImprint(latestImprint)

		// Reset history (use ref to get latest historyManager)
		historyManagerRef.current.resetHistory(latestImprint.board, latestHistory)

		// Show conflict message
		setConflictMessage(
			"Board was modified by another user. Your pending changes have been reverted.",
		)

		// Allow new operations
		setIsProcessing(false)

		// Notify parent
		onConflict?.(latestImprint.board, latestHistory)

		// Auto-dismiss after 5s
		setTimeout(() => setConflictMessage(null), 5000)
	}

	/* ========================================================================
	   ENQUEUE OPERATION
	======================================================================== */

	/**
	 * Enqueue an operation and apply it optimistically
	 * This is synchronous - user sees instant feedback
	 * Optimistic state is computed automatically from queue in useMemo
	 *
	 * @param diff - Diff to enqueue
	 * @param source - Source of operation (USER, UNDO, or REDO)
	 */
	const enqueueOperation = (diff: TileDiff, source: "USER" | "UNDO" | "REDO" = "USER") => {
		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("📥 Enqueuing operation:", diff.operationType, diff.tileId, "source:", source)

		// Add USER operations to history immediately (optimistic history)
		// This allows undo/redo to work even while operation is still processing
		if (source === "USER") {
			historyManagerRef.current.addDiffToHistory(diff)
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("📝 Added to history immediately, past.length:", historyManagerRef.current.history.past.length)
		}

		const operation: QueuedOperation = {
			id: crypto.randomUUID(),
			diff,
			status: "PENDING",
			createdAt: Date.now(),
			source,
		}

		// Add to queue - this will trigger useMemo to recompute optimistic state
		setQueue((prev) => {
			const newQueue = [...prev, operation]
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("📝 Queue updated, length:", newQueue.length)
			return newQueue
		})
	}

	/* ========================================================================
	   PUBLIC API
	======================================================================== */

	/**
	 * Place a tile from TileExplorer onto the board
	 * Pool update is handled automatically by useOptimistic reducer
	 */
	const placeTile = async (tileId: string, position: Position) => {
		// Use optimistic pool to find tile (in case it was just added optimistically)
		const tile = optimisticImprint.pool.find((t) => t.id === tileId)
		if (!tile) {
			// biome-ignore lint/suspicious/noConsole: Development debugging
			console.error(`Tile ${tileId} not found in pool`)
			return
		}

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("🎯 placeTile called:", tileId, "at", position)

		const diff = createPlaceTileDiff(tile, position, boardId)
		enqueueOperation(diff)
	}

	/**
	 * Resize a tile at its current position
	 */
	const resizeTile = async (tileId: string, newSize: Dimensions) => {
		// Find the tile from board cells
		const placedTile = historyManager.board.cells.find(
			(cell) => cell.tile?.id === tileId,
		)?.tile

		if (!placedTile) {
			// biome-ignore lint/suspicious/noConsole: Development debugging
			console.error(`Tile ${tileId} not found on board`)
			return
		}

		const diff = createResizeTileDiff(placedTile, newSize)
		enqueueOperation(diff)
	}

	/**
	 * Undo the last operation
	 *
	 * Takes the most recent operation from history, shifts it to future (undo),
	 * and enqueues the inverse operation to send to server.
	 */
	const undo = () => {
		const currentHistory = historyManagerRef.current

		if (currentHistory.history.past.length === 0) {
			// Nothing to undo
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("⏸️  Nothing to undo")
			return
		}

		// Get the last operation from history
		const diffToUndo = currentHistory.history.past[currentHistory.history.past.length - 1]

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("⏮️  Undoing operation from history:", diffToUndo.operationType, diffToUndo.tileId)

		// Invert the diff (swap before and after)
		const invertedDiff: TileDiff = {
			...diffToUndo,
			before: diffToUndo.after,
			after: diffToUndo.before,
		}

		// Update history immediately (shift past -> future)
		// This is reflected in UI immediately
		currentHistory.undo()

		// Enqueue the inverted operation as UNDO to send to server
		// (won't be added to history again because source !== "USER")
		enqueueOperation(invertedDiff, "UNDO")
	}

	/**
	 * Redo the last undone operation
	 * Redo operations go through the queue like any other operation
	 * They will be processed sequentially with proper conflict resolution
	 */
	const redo = () => {
		const currentHistory = historyManagerRef.current
		if (currentHistory.history.future.length === 0) {
			return
		}

		const nextDiff = currentHistory.history.future[0]

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("⏭️  Redoing:", nextDiff.operationType, nextDiff.tileId)

		// Update local history first (optimistic)
		currentHistory.redo()

		// Enqueue the operation as REDO (won't be added to history again)
		enqueueOperation(nextDiff, "REDO")
	}

	/* ========================================================================
	   RETURN
	======================================================================== */

	// Calculate queue length (pending + processing operations)
	const queueLength = queue.filter(
		(op) => op.status === "PENDING" || op.status === "PROCESSING",
	).length

	const hasQueuedOperations = queueLength > 0

	// USER operations are added to history immediately when enqueued
	// So we can check history directly for undo availability
	const canUndo = historyManager.canUndo

	// biome-ignore lint/suspicious/noConsole: Debug logging
	console.log("🎯 useBoardQueue render - canUndo:", canUndo, "history.past.length:", historyManager.history.past.length, "queueLength:", queueLength)

	return {
		// State (optimistic)
		board: optimisticImprint.board,
		pool: optimisticImprint.pool,

		// Server state (for debugging)
		serverBoard: imprint.board,
		serverPool: imprint.pool,

		// Queue info
		queueLength,
		hasQueuedOperations,

		// Status
		isPending,
		conflictMessage,

		// Operations (same API as useBoardDiff)
		placeTile,
		resizeTile,

		// History (undo/redo go through queue naturally)
		undo,
		redo,
		canUndo,
		canRedo: historyManager.canRedo,
	}
}
