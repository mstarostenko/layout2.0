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
import { useFetcher } from "react-router"
import type { TodoDiff, TodoList, ApplyTodoDiffInput } from "~/types/todo"
import { useTodoHistory } from "./useTodoHistory"
import {
	applyTodoDiff,
	createAddItemDiff,
	createDeleteItemDiff,
	createEditTextDiff,
	createToggleCompleteDiff,
} from "~/utils/todo-diff"
import type { action } from "~/routes/demo/queue/todolist"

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
	initialList: TodoList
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
export function useTodoQueue({ listId, initialList, onConflict }: UseTodoQueueOptions) {
	// Fetcher for BFF communication (Client→BFF→API)
	const fetcher = useFetcher<typeof action>()

	// Server state (source of truth)
	const [list, setList] = useState<TodoList>(initialList)

	// Operation queue (FIFO)
	const [queue, setQueue] = useState<QueuedOperation[]>([])

	// Processing flag (derived from fetcher state)
	const isProcessing = fetcher.state !== "idle"

	// Conflict message for UI
	const [conflictMessage, setConflictMessage] = useState<string | null>(null)

	// Track latest version synchronously to avoid stale closure issues
	// This ensures processOperation always uses the most recent version
	const latestVersionRef = React.useRef(initialList.version)

	// Track which operation is currently being processed (synchronous guard)
	// This prevents race conditions where useEffect fires before state updates commit
	const processingOpRef = React.useRef<string | null>(null)

	// Track last processed response to prevent double-processing same fetcher.data
	// fetcher.data persists between operations, so we need to deduplicate
	const lastProcessedResponseRef = React.useRef<string | null>(null)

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
	 * Queue processor - runs whenever queue changes
	 * Picks up the first PENDING operation and processes it
	 *
	 * CRITICAL: Uses ref guard to prevent race conditions from React state batching
	 */
	useEffect(() => {
		const pendingOps = queue.filter((op) => op.status === "PENDING")

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("[Queue Processor] Effect fired:", {
			pendingCount: pendingOps.length,
			isProcessing,
			processingOpRef: processingOpRef.current,
			queueLength: queue.length,
			fetcherState: fetcher.state,
		})

		// Check ref guard FIRST (synchronous!) before any other checks
		// This prevents double-processing when fetcher.submit() triggers re-render
		if (processingOpRef.current !== null) {
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("[Queue Processor] BLOCKED by ref guard:", processingOpRef.current)
			return
		}

		// Don't process if no pending ops
		if (pendingOps.length === 0) {
			return
		}

		// Don't process if already processing
		if (isProcessing) {
			return
		}

		// Mark as processing IMMEDIATELY in ref (synchronous!)
		// This MUST be set BEFORE calling processOperation
		processingOpRef.current = pendingOps[0].id

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("[Queue Processor] Setting ref guard:", pendingOps[0].id)

		// Process first pending operation
		processOperation(pendingOps[0])
	}, [queue, isProcessing])

	/* ========================================================================
	   PROCESS OPERATION
	======================================================================== */

	/**
	 * Process a single operation from the queue
	 * Submits operation to BFF action via fetcher
	 *
	 * Response handling is done in separate useEffect watching fetcher.data
	 *
	 * @param operation - Operation to process
	 */
	const processOperation = (operation: QueuedOperation) => {
		// Mark operation as PROCESSING in queue
		setQueue((prev) =>
			prev.map((op) =>
				op.id === operation.id ? { ...op, status: "PROCESSING" as const } : op,
			),
		)

		// Build input for action
		const input: ApplyTodoDiffInput = {
			listId,
			version: latestVersionRef.current, // ⚠️ CRITICAL: Use ref to avoid stale closure!
			diff: operation.diff,
		}

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("[useTodoQueue] processOperation:", {
			operationId: operation.id,
			diffType: operation.diff.operationType,
			versionUsed: latestVersionRef.current,
			listVersion: list.version,
			queueLength: queue.length,
		})

		// Create FormData (action expects FormData)
		const formData = new FormData()
		formData.append("input", JSON.stringify(input))

		// Submit to BFF action via fetcher (fire-and-forget)
		fetcher.submit(formData, { method: "POST" })

		// NOTE: Response handling moved to separate useEffect watching fetcher.data
	}

	/* ========================================================================
	   RESPONSE WATCHER
	======================================================================== */

	/**
	 * Watch for fetcher responses and update state accordingly
	 *
	 * This useEffect handles success/conflict/error responses from the BFF action.
	 * It runs when fetcher transitions to 'idle' state with data.
	 */
	useEffect(() => {
		// Only process when fetcher returns to idle with data
		if (fetcher.state !== "idle" || !fetcher.data) {
			return
		}

		const response = fetcher.data
		const processingOp = queue.find((op) => op.status === "PROCESSING")

		// Generate unique identifier for this response
		// This prevents processing the same fetcher.data multiple times
		const responseId = `${processingOp?.id || "none"}-${response?.ok}-${response?.latestList?.version}`

		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.log("[Response Watcher] Fired:", {
			fetcherState: fetcher.state,
			hasData: !!fetcher.data,
			processingOp: processingOp?.id || null,
			responseOk: response?.ok,
			responseVersion: response?.latestList?.version,
			currentRefVersion: latestVersionRef.current,
			responseId,
			lastProcessedId: lastProcessedResponseRef.current,
		})

		// Check if we already processed this response
		if (lastProcessedResponseRef.current === responseId) {
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.warn(
				"[Response Watcher] DUPLICATE - already processed this response, ignoring",
			)
			return
		}

		if (!processingOp) {
			// No operation in flight - this is stale data, ignore
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.warn("[Response Watcher] STALE DATA - no processing op, ignoring response")
			return
		}

		// Mark this response as processed
		lastProcessedResponseRef.current = responseId

		// Check for invalid response (should have 'ok' field)
		if (typeof response.ok !== "boolean") {
			// biome-ignore lint/suspicious/noConsole: Error logging
			console.error("Invalid response from action:", response)

			// Clear queue on error
			setQueue([])
			setConflictMessage("Network error. Please try again.")
			setTimeout(() => setConflictMessage(null), 5000)

			// Clear processing ref on error (allow next operation)
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("[Queue Processor] Clearing ref (ERROR)")
			processingOpRef.current = null
			return
		}

		// SUCCESS PATH
		if (response.ok) {
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("[useTodoQueue] SUCCESS response:", {
				operationId: processingOp.id,
				oldVersion: latestVersionRef.current,
				newVersion: response.latestList?.version,
				latestVersion: response.latestVersion,
				remainingQueue: queue.length - 1,
			})

			// CRITICAL CHECK: Verify version actually incremented
			if (
				response.latestList &&
				response.latestList.version <= latestVersionRef.current
			) {
				// biome-ignore lint/suspicious/noConsole: Error logging
				console.error(
					"[useTodoQueue] VERSION DID NOT INCREMENT!",
					{
						expected: latestVersionRef.current + 1,
						received: response.latestList.version,
						operationId: processingOp.id,
						diffType: processingOp.diff.operationType,
					},
				)
			}

			// Update server state with new version
			if (response.latestList) {
				setList(response.latestList)
				// Update ref synchronously to ensure next operation uses correct version
				latestVersionRef.current = response.latestList.version
			}

			// Remove operation from queue
			setQueue((prev) => prev.filter((op) => op.id !== processingOp.id))

			// Clear processing ref (allow next operation)
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("[Queue Processor] Clearing ref (SUCCESS)")
			processingOpRef.current = null
		}
		// CONFLICT PATH
		else {
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.error("[useTodoQueue] CONFLICT detected:", {
				operationId: processingOp.id,
				clientVersion: latestVersionRef.current,
				serverVersion: response.latestList?.version,
				queueLength: queue.length,
			})

			if (response.latestList) {
				handleConflict({
					latestList: response.latestList,
					latestHistory: response.latestHistory || [],
				})
			} else {
				// Other failure - clear queue
				setQueue([])
			}

			// Clear processing ref on conflict (allow retry)
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.log("[Queue Processor] Clearing ref (CONFLICT)")
			processingOpRef.current = null
		}
		// NOTE: Explicitly NOT depending on 'queue' to avoid re-running on every queue change
		// We only care about fetcher state changes and processingOp is found from current queue
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [fetcher.state, fetcher.data])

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
		// Update ref with server version
		latestVersionRef.current = latestList.version

		// Reset history
		historyManager.resetHistory(latestList, latestHistory)

		// Show conflict message
		setConflictMessage(
			"List was modified by another user. Your pending changes have been reverted.",
		)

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
