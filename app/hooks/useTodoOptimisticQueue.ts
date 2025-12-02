/**
 * useTodoOptimisticQueue - Hybrid approach combining useOptimistic + Queue
 *
 * Best of both worlds:
 * - Uses React 19's useOptimistic for instant UI updates
 * - Uses internal queue for sequential execution (prevents version conflicts)
 * - Non-blocking UI (operations queued, not blocked)
 *
 * Key differences from useTodoHandler:
 * - Operations don't block each other (queued instead)
 * - No version conflicts from concurrent operations
 * - Similar API to useTodoQueue but with useOptimistic
 */

import { useEffect, useOptimistic, useState } from "react"
import type { TodoDiff, TodoList } from "~/types/todo"
import { useTodoHistory } from "./useTodoHistory"
import {
	applyTodoDiff,
	createAddItemDiff,
	createDeleteItemDiff,
	createEditTextDiff,
	createToggleCompleteDiff,
} from "~/utils/todo-diff"
import { applyTodoDiffMutation } from "~/todolist-api/api"

interface QueuedOperation {
	id: string
	diff: TodoDiff
	status: "PENDING" | "PROCESSING"
	source: "USER" | "UNDO" | "REDO"
}

interface UseTodoOptimisticQueueOptions {
	listId: string
	initialList: TodoList
	onConflict?: (serverList: TodoList, serverHistory: TodoDiff[]) => void
}

/**
 * Hybrid hook: useOptimistic + Queue
 * Combines instant UI feedback with conflict-free sequential execution
 */
export function useTodoOptimisticQueue({
	listId,
	initialList,
	onConflict,
}: UseTodoOptimisticQueueOptions) {
	const [list, setList] = useState<TodoList>(initialList)
	const [queue, setQueue] = useState<QueuedOperation[]>([])
	const [isProcessing, setIsProcessing] = useState(false)
	const [conflictMessage, setConflictMessage] = useState<string | null>(null)

	const historyManager = useTodoHistory({ initialList: list })

	// useOptimistic for instant UI updates
	// Computes optimistic state by applying all pending diffs
	const [optimisticList, setOptimisticList] = useOptimistic(
		list,
		(currentList: TodoList, diffs: TodoDiff[]) => {
			let result = currentList
			for (const diff of diffs) {
				try {
					result = applyTodoDiff(result, diff)
				} catch (error) {
					// biome-ignore lint/suspicious/noConsole: Development debugging
					console.error("Failed to apply optimistic diff:", error)
				}
			}
			return result
		},
	)

	/**
	 * Enqueue an operation
	 * Immediately updates optimistic UI, operation processes when ready
	 */
	const enqueueOperation = (diff: TodoDiff, source: "USER" | "UNDO" | "REDO" = "USER") => {
		const operationId = crypto.randomUUID()

		// Add to history for USER operations
		if (source === "USER") {
			historyManager.addDiffToHistory(diff)
		}

		// Update optimistic UI immediately (OUTSIDE startTransition)
		// Use current queue + new diff
		const allDiffs = queue.map((op) => op.diff).concat(diff)
		setOptimisticList(allDiffs)

		// Add to queue (after optimistic update)
		setQueue((prev) => [
			...prev,
			{
				id: operationId,
				diff,
				status: "PENDING",
				source,
			},
		])
	}

	/**
	 * Process a single operation from the queue
	 */
	const processOperation = async (operation: QueuedOperation) => {
		setIsProcessing(true)

		// Mark as PROCESSING
		setQueue((prev) =>
			prev.map((op) =>
				op.id === operation.id ? { ...op, status: "PROCESSING" as const } : op,
			),
		)

		try {
			const response = await applyTodoDiffMutation({
				listId,
				version: list.version,
				diff: operation.diff,
			})

			if (response.ok && response.latestList) {
				// Success: update server state
				setList(response.latestList)
				historyManager.syncList(response.latestList)

				// Remove from queue
				setQueue((prev) => prev.filter((op) => op.id !== operation.id))
			} else if (!response.ok && response.latestList) {
				// Conflict: clear queue and reset to server state
				setConflictMessage(
					"List was modified by another user. Pending changes have been discarded.",
				)

				setQueue([])
				setList(response.latestList)
				historyManager.resetHistory(response.latestList, response.latestHistory || [])

				onConflict?.(response.latestList, response.latestHistory || [])

				setTimeout(() => setConflictMessage(null), 5000)
			}
		} catch (error) {
			// biome-ignore lint/suspicious/noConsole: Development debugging
			console.error("Failed to process operation:", error)

			// Remove failed operation from queue
			setQueue((prev) => prev.filter((op) => op.id !== operation.id))
		}

		setIsProcessing(false)
	}

	/**
	 * Queue processor - runs whenever queue or isProcessing changes
	 */
	useEffect(() => {
		const pendingOps = queue.filter((op) => op.status === "PENDING")

		if (isProcessing || pendingOps.length === 0) {
			return
		}

		processOperation(pendingOps[0])
	}, [queue, isProcessing])

	// Update optimistic state whenever queue changes
	// This keeps the optimistic UI in sync with the queue
	useEffect(() => {
		setOptimisticList(queue.map((op) => op.diff))
	}, [queue])

	/**
	 * Public API
	 */
	const addItem = async (text: string) => {
		const diff = createAddItemDiff(text, listId)
		enqueueOperation(diff)
	}

	const toggleComplete = async (itemId: string) => {
		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) return

		const diff = createToggleCompleteDiff(item)
		enqueueOperation(diff)
	}

	const editText = async (itemId: string, newText: string) => {
		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) return

		const diff = createEditTextDiff(item, newText)
		enqueueOperation(diff)
	}

	const deleteItem = async (itemId: string) => {
		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) return

		const diff = createDeleteItemDiff(item)
		enqueueOperation(diff)
	}

	const undo = async () => {
		if (historyManager.history.past.length === 0) return

		const diffToUndo =
			historyManager.history.past[historyManager.history.past.length - 1]

		const invertedDiff: TodoDiff = {
			...diffToUndo,
			before: diffToUndo.after,
			after: diffToUndo.before,
		}

		historyManager.undo()
		enqueueOperation(invertedDiff, "UNDO")
	}

	const redo = async () => {
		if (historyManager.history.future.length === 0) return

		const nextDiff = historyManager.history.future[0]

		historyManager.redo()
		enqueueOperation(nextDiff, "REDO")
	}

	return {
		list: optimisticList,
		serverList: list,
		queueLength: queue.length,
		hasQueuedOperations: queue.length > 0,
		conflictMessage,

		addItem,
		toggleComplete,
		editText,
		deleteItem,

		undo,
		redo,
		canUndo: historyManager.canUndo,
		canRedo: historyManager.canRedo,
	}
}
