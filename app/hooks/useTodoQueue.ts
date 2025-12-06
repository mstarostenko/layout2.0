/**
 * useTodoQueue - Operation Queue for Sequential Execution & Conflict Resolution
 *
 * Mirrors the architecture of useBoardQueue but for TodoList domain.
 * Implements queue-based optimistic updates with sequential execution.
 *
 * ## Key Features
 * - Sequential FIFO execution (one operation at a time)
 * - Optimistic UI via useMemo (instant feedback)
 * - Version-based Optimistic Concurrency Control (OCC)
 * - Conflict resolution (clear queue on version mismatch)
 * - Race condition prevention via ref guards
 * - Undo/redo support with diff-based history
 *
 * ## Architecture: Client → BFF → API
 * ```
 * useTodoQueue Hook
 *     ↓ useFetcher().submit()
 * Route Action (BFF layer)
 *     ↓ graphqlRequest()
 * NestJS GraphQL API
 * ```
 *
 * ## Data Flow
 * ```
 * User Action (addItem/toggleComplete/etc)
 *     ↓
 * enqueueOperation(diff)
 *     ├→ Add to queue as PENDING
 *     ├→ Add to history (if USER source)
 *     └→ Trigger optimistic UI update (useMemo)
 *     ↓
 * Queue Processor (useEffect - watches queue)
 *     ├→ Check ref guard (prevent double-processing)
 *     ├→ Check isProcessing (wait for fetcher)
 *     ├→ Mark first PENDING op as PROCESSING
 *     └→ Call processOperation()
 *     ↓
 * processOperation()
 *     ├→ Build FormData with diff + version (from ref!)
 *     └→ Submit via fetcher.submit() → BFF action
 *     ↓
 * Response Watcher (useEffect - watches fetcher.state)
 *     ├→ Wait for fetcher.state === "idle"
 *     ├→ Deduplicate response (check lastProcessedResponseId)
 *     ├→ Validate response has 'ok' field
 *     └→ Route to handler:
 *         ├→ handleSuccessResponse()
 *         │   ├→ Update list state + ref version
 *         │   ├→ Remove operation from queue
 *         │   └→ Clear ref guard → next operation starts
 *         │
 *         ├→ handleConflictResponse()
 *         │   ├→ Clear ENTIRE queue
 *         │   ├→ Reset to server state + version
 *         │   └→ Clear ref guard
 *         │
 *         └→ handleErrorResponse()
 *             ├→ Clear queue
 *             ├→ Show error message
 *             └→ Clear ref guard
 * ```
 *
 * ## Race Condition Prevention
 *
 * Uses `queueContextRef` (synchronous ref) instead of state to prevent:
 * 1. Double-processing: Check `processingOpId` FIRST before starting operation
 * 2. Stale versions: Track `latestVersion` synchronously for correct OCC
 * 3. Duplicate responses: Deduplicate via `lastProcessedResponseId`
 *
 * Why refs? State updates are batched in React 19. When `fetcher.submit()`
 * triggers re-render, state may not commit before Queue Processor runs again,
 * causing duplicate submissions. Refs update synchronously (immediately).
 *
 * ## State Machine
 * ```
 * PENDING → PROCESSING → removed
 *    ↑           ↓
 *    └─────(on error/conflict, clear all)
 * ```
 */

import React, { useEffect, useState } from "react"
import { useFetcher } from "react-router"
import type { action } from "~/routes/demo/queue/todolist"
import type { ApplyTodoDiffInput, TodoDiff, TodoList } from "~/types/todo"
import {
	applyTodoDiff,
	createAddItemDiff,
	createDeleteItemDiff,
	createEditTextDiff,
	createToggleCompleteDiff,
} from "~/utils/todo-diff"
import { useTodoHistory } from "./useTodoHistory"

/* ============================================================================
   DEV UTILITIES
============================================================================ */

/**
 * Development-only logging utility
 * Logs are stripped from production builds
 *
 * @param message - Log message
 * @param data - Optional data to log
 */
const devLog = (message: string, data?: unknown) => {
	if (import.meta.env.DEV) {
		// biome-ignore lint/suspicious/noConsole: Development-only logging
		console.log(message, data)
	}
}

/* ============================================================================
   TYPES
============================================================================ */

/**
 * Queue context holds synchronous state for race condition prevention.
 *
 * Why refs instead of state?
 * - State updates are async (batched in React 19)
 * - Refs update synchronously (immediately)
 * - Critical for preventing double-processing when fetcher.submit()
 *   triggers re-render before state commits
 *
 * Fields:
 * - latestVersion: Track version synchronously for correct OCC
 * - processingOpId: Guard against processing multiple ops simultaneously
 * - lastProcessedResponseId: Prevent re-processing same fetcher.data
 */
interface QueueContext {
	latestVersion: number
	processingOpId: string | null
	lastProcessedResponseId: string | null
}

/**
 * Operation status in the queue state machine
 *
 * State transitions:
 * - PENDING → PROCESSING (when picked up by queue processor)
 * - PROCESSING → removed (when response received from server)
 */
enum OperationStatus {
	PENDING = "PENDING",
	PROCESSING = "PROCESSING",
}

/**
 * Queued operation awaiting execution
 */
interface QueuedOperation {
	id: string // Unique identifier for tracking and removal
	diff: TodoDiff // The operation to execute
	status: OperationStatus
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

	// Queue context - consolidates all synchronous state tracking
	const queueContextRef = React.useRef<QueueContext>({
		latestVersion: initialList.version,
		processingOpId: null,
		lastProcessedResponseId: null,
	})

	// Compute optimistic state by applying all pending queue diffs
	// This runs on every render when queue changes
	const optimisticList = React.useMemo(() => {
		const pendingDiffs = queue
			.filter((op) => op.status === OperationStatus.PENDING || op.status === OperationStatus.PROCESSING)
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
	// biome-ignore lint/correctness/useExhaustiveDependencies: processOperation and fetcher.state are intentionally not in deps
	useEffect(() => {
		const pendingOps = queue.filter((op) => op.status === OperationStatus.PENDING)

		devLog("[Queue Processor] Effect fired:", {
			pendingCount: pendingOps.length,
			isProcessing,
			processingOpId: queueContextRef.current.processingOpId,
			queueLength: queue.length,
			fetcherState: fetcher.state,
		})

		// CRITICAL: Check ref guard FIRST before any other checks
		// This prevents double-processing when fetcher.submit() triggers re-render
		if (queueContextRef.current.processingOpId !== null) {
			devLog("[Queue Processor] BLOCKED by ref guard:", queueContextRef.current.processingOpId)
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
		queueContextRef.current.processingOpId = pendingOps[0].id

		devLog("[Queue Processor] Setting ref guard:", pendingOps[0].id)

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
		setQueue((prev) => prev.map((op) => (op.id === operation.id ? { ...op, status: OperationStatus.PROCESSING } : op)))

		// Build input for action
		const input: ApplyTodoDiffInput = {
			listId,
			version: queueContextRef.current.latestVersion, // ⚠️ CRITICAL: Use ref to avoid stale closure!
			diff: operation.diff,
		}

		devLog("[useTodoQueue] processOperation:", {
			operationId: operation.id,
			diffType: operation.diff.operationType,
			versionUsed: queueContextRef.current.latestVersion,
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
	   RESPONSE HANDLERS
	======================================================================== */

	/**
	 * Handle successful operation response
	 * Updates server state with new version and removes operation from queue
	 *
	 * @param response - Action response with success flag
	 * @param processingOp - The operation that was processed
	 */
	const handleSuccessResponse = (response: NonNullable<typeof fetcher.data>, processingOp: QueuedOperation) => {
		devLog("[useTodoQueue] SUCCESS response:", {
			operationId: processingOp.id,
			oldVersion: queueContextRef.current.latestVersion,
			newVersion: response.latestList?.version,
			latestVersion: response.latestVersion,
			remainingQueue: queue.length - 1,
		})

		// CRITICAL CHECK: Verify version actually incremented
		if (response.latestList && response.latestList.version <= queueContextRef.current.latestVersion) {
			// biome-ignore lint/suspicious/noConsole: Error logging
			console.error("[useTodoQueue] VERSION DID NOT INCREMENT!", {
				expected: queueContextRef.current.latestVersion + 1,
				received: response.latestList.version,
				operationId: processingOp.id,
				diffType: processingOp.diff.operationType,
			})
		}

		// Update server state with new version
		if (response.latestList) {
			setList(response.latestList)
			// Update ref synchronously to ensure next operation uses correct version
			queueContextRef.current.latestVersion = response.latestList.version
		}

		// Remove operation from queue
		setQueue((prev) => prev.filter((op) => op.id !== processingOp.id))

		// Clear processing ref (allow next operation)
		devLog("[Queue Processor] Clearing ref (SUCCESS)")
		queueContextRef.current.processingOpId = null
	}

	/**
	 * Handle conflict response (version mismatch)
	 * Clears entire queue and resets to server state
	 *
	 * @param response - Action response with conflict flag
	 * @param processingOp - The operation that failed
	 */
	const handleConflictResponse = (response: NonNullable<typeof fetcher.data>, processingOp: QueuedOperation) => {
		// biome-ignore lint/suspicious/noConsole: Debug logging
		console.error("[useTodoQueue] CONFLICT detected:", {
			operationId: processingOp.id,
			clientVersion: queueContextRef.current.latestVersion,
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
		devLog("[Queue Processor] Clearing ref (CONFLICT)")
		queueContextRef.current.processingOpId = null
	}

	/**
	 * Handle invalid response (network error or malformed data)
	 * Clears queue and shows error message
	 */
	const handleErrorResponse = () => {
		// biome-ignore lint/suspicious/noConsole: Error logging
		console.error("Invalid response from action")

		// Clear queue on error
		setQueue([])
		setConflictMessage("Network error. Please try again.")
		setTimeout(() => setConflictMessage(null), 5000)

		// Clear processing ref on error (allow next operation)
		devLog("[Queue Processor] Clearing ref (ERROR)")
		queueContextRef.current.processingOpId = null
	}

	/* ========================================================================
	   RESPONSE WATCHER
	======================================================================== */

	/**
	 * Watch for fetcher responses and route to appropriate handler
	 *
	 * This useEffect watches fetcher state and routes responses to:
	 * - handleSuccessResponse (operation succeeded)
	 * - handleConflictResponse (version mismatch)
	 * - handleErrorResponse (network or validation error)
	 */
	// biome-ignore lint/correctness/useExhaustiveDependencies: Handlers and queue are intentionally not in deps to prevent re-runs on every queue change
	useEffect(() => {
		// Only process when fetcher returns to idle with data
		if (fetcher.state !== "idle" || !fetcher.data) {
			return
		}

		const response = fetcher.data
		const processingOp = queue.find((op) => op.status === OperationStatus.PROCESSING)

		// Generate unique identifier for deduplication
		const responseId = `${processingOp?.id || "none"}-${response?.ok}-${response?.latestList?.version}`

		devLog("[Response Watcher] Fired:", {
			responseId,
			lastProcessedId: queueContextRef.current.lastProcessedResponseId,
		})

		// Check for duplicate response
		if (queueContextRef.current.lastProcessedResponseId === responseId) {
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.warn("[Response Watcher] DUPLICATE - already processed")
			return
		}

		// Check for stale response
		if (!processingOp) {
			// biome-ignore lint/suspicious/noConsole: Debug logging
			console.warn("[Response Watcher] STALE DATA - no processing op")
			return
		}

		// Mark response as processed
		queueContextRef.current.lastProcessedResponseId = responseId

		// Route to appropriate handler
		if (typeof response.ok !== "boolean") {
			handleErrorResponse()
		} else if (response.ok) {
			handleSuccessResponse(response, processingOp)
		} else {
			handleConflictResponse(response, processingOp)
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
		queueContextRef.current.latestVersion = latestList.version

		// Reset history
		historyManager.resetHistory(latestList, latestHistory)

		// Show conflict message
		setConflictMessage("List was modified by another user. Your pending changes have been reverted.")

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
	const enqueueOperation = (diff: TodoDiff, source: "USER" | "UNDO" | "REDO" = "USER") => {
		// Add USER operations to history immediately (optimistic history)
		// This allows undo/redo to work even while operation is still processing
		if (source === "USER") {
			historyManager.addDiffToHistory(diff)
		}

		const operation: QueuedOperation = {
			id: crypto.randomUUID(),
			diff,
			status: OperationStatus.PENDING,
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
		const diffToUndo = historyManager.history.past[historyManager.history.past.length - 1]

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
		(op) => op.status === OperationStatus.PENDING || op.status === OperationStatus.PROCESSING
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
