/**
 * useTodoForm - React 19 useOptimistic with Form Actions
 *
 * Approach 2: Form-based actions with useOptimistic
 * - React 19's useOptimistic for immediate UI updates
 * - Form submissions instead of event handlers
 * - No manual startTransition needed (forms handle it)
 * - Progressive enhancement support
 *
 * Best for: Form-heavy apps, progressive enhancement
 */

import { useOptimistic, useState } from "react"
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

interface UseTodoFormOptions {
	listId: string
	initialList: TodoList
	onConflict?: (serverList: TodoList, serverHistory: TodoDiff[]) => void
}

/**
 * Hook for managing TodoList with useOptimistic + form actions
 *
 * Key differences from Handler approach:
 * - Uses form actions instead of direct event handlers
 * - No manual startTransition (forms automatically use transitions)
 * - More verbose (FormData parsing) but better progressive enhancement
 */
export function useTodoForm({
	listId,
	initialList,
	onConflict,
}: UseTodoFormOptions) {
	const [list, setList] = useState<TodoList>(initialList)
	const [conflictMessage, setConflictMessage] = useState<string | null>(null)

	// History management
	const historyManager = useTodoHistory({ initialList: list })

	// React 19's useOptimistic for immediate UI updates
	const [optimisticList, setOptimisticList] = useOptimistic(
		list,
		(currentList: TodoList, diff: TodoDiff) => {
			try {
				return applyTodoDiff(currentList, diff)
			} catch (error) {
				// biome-ignore lint/suspicious/noConsole: Development debugging
				console.error("Failed to apply optimistic diff:", error)
				return currentList
			}
		},
	)

	/**
	 * Execute a diff operation with optimistic update
	 */
	const executeDiff = async (
		diff: TodoDiff,
		source: "USER" | "UNDO" | "REDO" = "USER",
	) => {
		// Apply optimistic update immediately (OUTSIDE async work)
		setOptimisticList(diff)

		// Add to history immediately for USER operations
		if (source === "USER") {
			historyManager.addDiffToHistory(diff)
		}

		// Form actions automatically wrap in startTransition
		try {
			const response = await applyTodoDiffMutation({
				listId,
				version: list.version,
				diff,
			})

			if (response.ok && response.latestList) {
				// Trust optimistic update, only sync server state
				setList(response.latestList)
				historyManager.syncList(response.latestList)
			} else if (!response.ok && response.latestList) {
				// Conflict: reset to server state
				setConflictMessage(
					"List was modified by another user. Your changes have been reverted.",
				)

				setList(response.latestList)
				historyManager.resetHistory(
					response.latestList,
					response.latestHistory || [],
				)

				onConflict?.(response.latestList, response.latestHistory || [])

				setTimeout(() => setConflictMessage(null), 5000)
			}
		} catch (error) {
			// biome-ignore lint/suspicious/noConsole: Development debugging
			console.error("Failed to apply diff:", error)
		}
	}

	/**
	 * Form action for adding a new item
	 */
	const addItemAction = async (formData: FormData) => {
		const text = formData.get("text") as string
		if (!text || text.trim() === "") return

		const diff = createAddItemDiff(text.trim(), listId)
		await executeDiff(diff)
	}

	/**
	 * Form action for toggling completion
	 */
	const toggleCompleteAction = async (formData: FormData) => {
		const itemId = formData.get("itemId") as string
		if (!itemId) return

		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) return

		const diff = createToggleCompleteDiff(item)
		await executeDiff(diff)
	}

	/**
	 * Form action for editing text
	 */
	const editTextAction = async (formData: FormData) => {
		const itemId = formData.get("itemId") as string
		const newText = formData.get("text") as string
		if (!itemId || !newText) return

		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) return

		const diff = createEditTextDiff(item, newText)
		await executeDiff(diff)
	}

	/**
	 * Form action for deleting an item
	 */
	const deleteItemAction = async (formData: FormData) => {
		const itemId = formData.get("itemId") as string
		if (!itemId) return

		const item = optimisticList.items.find((i) => i.id === itemId)
		if (!item) return

		const diff = createDeleteItemDiff(item)
		await executeDiff(diff)
	}

	/**
	 * Form action for undo
	 */
	const undoAction = async () => {
		if (historyManager.history.past.length === 0) return

		const diffToUndo =
			historyManager.history.past[historyManager.history.past.length - 1]

		// Invert the diff
		const invertedDiff: TodoDiff = {
			...diffToUndo,
			before: diffToUndo.after,
			after: diffToUndo.before,
		}

		// Update local history first
		historyManager.undo()

		// Apply optimistic update immediately
		setOptimisticList(invertedDiff)

		// Execute mutation
		try {
			const response = await applyTodoDiffMutation({
				listId,
				version: list.version,
				diff: invertedDiff,
			})

			if (response.ok && response.latestList) {
				setList(response.latestList)
				historyManager.syncList(response.latestList)
			} else if (!response.ok && response.latestList) {
				// Conflict
				setConflictMessage(
					"List was modified by another user. Your changes have been reverted.",
				)
				setList(response.latestList)
				historyManager.resetHistory(
					response.latestList,
					response.latestHistory || [],
				)
				onConflict?.(response.latestList, response.latestHistory || [])
				setTimeout(() => setConflictMessage(null), 5000)
			}
		} catch (error) {
			// biome-ignore lint/suspicious/noConsole: Development debugging
			console.error("Failed to undo:", error)
		}
	}

	/**
	 * Form action for redo
	 */
	const redoAction = async () => {
		if (historyManager.history.future.length === 0) return

		const nextDiff = historyManager.history.future[0]

		// Update local history first
		historyManager.redo()

		// Apply optimistic update immediately
		setOptimisticList(nextDiff)

		// Execute mutation
		try {
			const response = await applyTodoDiffMutation({
				listId,
				version: list.version,
				diff: nextDiff,
			})

			if (response.ok && response.latestList) {
				setList(response.latestList)
				historyManager.syncList(response.latestList)
			} else if (!response.ok && response.latestList) {
				// Conflict
				setConflictMessage(
					"List was modified by another user. Your changes have been reverted.",
				)
				setList(response.latestList)
				historyManager.resetHistory(
					response.latestList,
					response.latestHistory || [],
				)
				onConflict?.(response.latestList, response.latestHistory || [])
				setTimeout(() => setConflictMessage(null), 5000)
			}
		} catch (error) {
			// biome-ignore lint/suspicious/noConsole: Development debugging
			console.error("Failed to redo:", error)
		}
	}

	return {
		list: optimisticList,
		serverList: list,
		conflictMessage,

		// Form actions
		addItemAction,
		toggleCompleteAction,
		editTextAction,
		deleteItemAction,
		undoAction,
		redoAction,

		canUndo: historyManager.canUndo,
		canRedo: historyManager.canRedo,
	}
}
