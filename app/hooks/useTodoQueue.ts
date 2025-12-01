/**
 * useTodoQueue - Operation Queue for Sequential Execution & Conflict Resolution
 *
 * Mirrors the architecture of useBoardQueue but for TodoList domain
 * Implements queue-based optimistic updates with sequential execution
 *
 * Key features:
 * - Sequential execution (one operation at a time)
 * - Optimistic updates via useMemo
 * - Conflict resolution (clear queue on version mismatch)
 * - Undo/redo support
 * - Finite history (50 operations max)
 */

import React, { useEffect, useState } from "react"
import type { TodoDiff, TodoList } from "~/types/todo"
import { useTodoHistory } from "./useTodoHistory"
import {
	applyTodoDiff,
	createAddItemDiff,
	createDeleteItemDiff,
	createEditTextDiff,
	createToggleCompleteDiff,
} from "~/utils/todo-diff"
import { applyTodoDiffMutation, getTodoListQuery } from "~/todolist-api/api"

/* ============================================================================
   TYPES
============================================================================ */

/**
 * Queued operation awaiting execution
 */
interface QueuedOperation {
	id: string // Unique identifier for tracking and removal
	diff: TodoDiff // The operation to execute
	status: "PENDING" | "PROCESSING"
	source: "USER" | "UNDO" | "REDO" // Determines history behavior
}

/**
 * Hook options
 */
interface UseTodoQueueOptions {
	listId: string
	onConflict?: (serverList: TodoList, serverHistory: TodoDiff[]) => void
}

/* ============================================================================
   MAIN HOOK
============================================================================ */

/**
 * Hook for managing TodoList state with operation queue
 *
 * Features:
 * - useMemo for computing optimistic state from pending diffs
 * - Sequential operation execution (one at a time)
 * - Conflict resolution (clear entire queue on conflict)
 * - Diff-based history for undo/redo
 *
 * @param options.listId - ID of the list to manage
 * @param options.onConflict - Callback when server rejects optimistic update
 * @returns List state and operations
 */
export function useTodoQueue({ listId, onConflict }: UseTodoQueueOptions) {
	// Get initial data
	const initialList = getTodoListQuery(listId)

	// Server state (source of truth)
	const [list, setList] = useState<TodoList>(initialList)

	// Operation queue (FIFO)
	const [queue, setQueue] = useState<QueuedOperation[]>([])

	// Processing flag (prevents concurrent processing)
	const [isProcessing, setIsProcessing] = useState(false)

	// Conflict message for UI
	const [conflictMessage, setConflictMessage] = useState<string | null>(null)

	// Compute optimistic state by applying all pending queue diffs
	// This runs on every render when queue changes
	const optimisticList = React.useMemo(() => {
		const pendingDiffs = queue
			.filter((op) => op.status === "PENDING" || op.status === "PROCESSING")
			.map((op) => op.diff)

		let result = list
		for (const diff of pendingDiffs) {
			result = applyTodoDiff(result, diff)
		}

		return result
	}, [list, queue])

	// History management
	const historyManager = useTodoHistory({
		initialList: list,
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
	 * Sends API call and handles success/conflict
	 *
	 * @param operation - Operation to process
	 */
	const processOperation = async (operation: QueuedOperation) => {
		setIsProcessing(true)

		// Mark operation as PROCESSING in queue
		setQueue((prev) =>
			prev.map((op) =>
				op.id === operation.id ? { ...op, status: "PROCESSING" as const } : op,
			),
		)

		try {
			// Call API
			const response = await applyTodoDiffMutation({
				listId,
				version: list.version, // ⚠️ CRITICAL: Use server version!
				diff: operation.diff,
			})

			// SUCCESS PATH
			if (response.ok) {
				// Check if operation is still in queue (might have been cancelled)
				setQueue((prev) => {
					const stillInQueue = prev.some((op) => op.id === operation.id)

					if (!stillInQueue) {
						// Operation was cancelled while in flight, ignore the response
						setIsProcessing(false)
						return prev
					}

					// Operation still in queue, apply the response
					// Update server state with new version
					if (response.latestList) {
						setList(response.latestList)
					}

					// History was already updated when operation was enqueued
					// No need to add to history again here

					// Allow next operation
					setIsProcessing(false)

					// Remove from queue
					return prev.filter((op) => op.id !== operation.id)
				})
			} else {
				// CONFLICT/FAILURE PATH (ok: false)
				if (response.latestList) {
					handleConflict({
						latestList: response.latestList,
						latestHistory: response.latestHistory || [],
					})
				} else {
					// Other failure without latestList
					// Clear queue and allow retry
					setQueue([])
					setIsProcessing(false)
				}
			}
		} catch (error) {
			// EXCEPTION PATH (network error, etc)
			// biome-ignore lint/suspicious/noConsole: Error logging
			console.error("Error processing operation:", error)

			// Clear queue and reset
			setQueue([])
			setIsProcessing(false)
		}
	}

	/* ========================================================================
	   CONFLICT RESOLUTION
	======================================================================== */

	/**
	 * Handle conflict when server rejects operation
	 * Clears ENTIRE queue and resets to server state
	 *
	 * @param data - Server's latest state
	 */
	const handleConflict = (data: { latestList: TodoList; latestHistory: TodoDiff[] }) => {
		const { latestList, latestHistory } = data

		// Clear ENTIRE queue
		setQueue([])

		// Reset to server state
		setList(latestList)

		// Reset history
		historyManager.resetHistory(latestList, latestHistory)

		// Show conflict message
		setConflictMessage(
			"List was modified by another user. Your pending changes have been reverted.",
		)

		// Allow new operations
		setIsProcessing(false)

		// Notify parent
		onConflict?.(latestList, latestHistory)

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
	const enqueueOperation = (
		diff: TodoDiff,
		source: "USER" | "UNDO" | "REDO" = "USER",
	) => {
		// Add USER operations to history immediately (optimistic history)
		// This allows undo/redo to work even while operation is still processing
		if (source === "USER") {
			historyManager.addDiffToHistory(diff)
		}

		const operation: QueuedOperation = {
			id: crypto.randomUUID(),
			diff,
			status: "PENDING",
			source,
		}

		// Add to queue - this will trigger useMemo to recompute optimistic state
		setQueue((prev) => [...prev, operation])
	}

	/* ========================================================================
	   PUBLIC API
	======================================================================== */

	/**
	 * Add a new item to the list
	 */
	const addItem = (text: string) => {
		const diff = createAddItemDiff(text, listId)
		enqueueOperation(diff)
	}

	/**
	 * Toggle an item's completed status
	 */
	const toggleComplete = (itemId: string) => {
		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) {
			return
		}

		const diff = createToggleCompleteDiff(item)
		enqueueOperation(diff)
	}

	/**
	 * Edit an item's text
	 */
	const editText = (itemId: string, newText: string) => {
		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) {
			return
		}

		const diff = createEditTextDiff(item, newText)
		enqueueOperation(diff)
	}

	/**
	 * Delete an item from the list
	 */
	const deleteItem = (itemId: string) => {
		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) {
			return
		}

		const diff = createDeleteItemDiff(item)
		enqueueOperation(diff)
	}

	/**
	 * Undo the last operation
	 *
	 * Takes the most recent operation from history, shifts it to future (undo),
	 * and enqueues the inverse operation to send to server.
	 */
	const undo = () => {
		if (historyManager.history.past.length === 0) {
			return
		}

		// Get the last operation from history
		const diffToUndo =
			historyManager.history.past[historyManager.history.past.length - 1]

		// Invert the diff (swap before and after)
		const invertedDiff: TodoDiff = {
			...diffToUndo,
			before: diffToUndo.after,
			after: diffToUndo.before,
		}

		// Update history immediately (shift past -> future)
		// This is reflected in UI immediately
		historyManager.undo()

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
		if (historyManager.history.future.length === 0) {
			return
		}

		const nextDiff = historyManager.history.future[0]

		// Update local history first (optimistic)
		historyManager.redo()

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

	return {
		// State (optimistic - computed from queue)
		list: optimisticList,

		// Queue info
		queueLength,
		hasQueuedOperations,

		// Status
		conflictMessage,

		// Operations
		addItem,
		toggleComplete,
		editText,
		deleteItem,

		// History (undo/redo go through queue naturally)
		undo,
		redo,
		canUndo: historyManager.canUndo,
		canRedo: historyManager.canRedo,
	}
}
