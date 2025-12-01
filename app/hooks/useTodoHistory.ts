/**
 * History management hook for undo/redo functionality in TodoList
 * Manages a stack-based history with a 50-operation limit
 *
 * Mirrors the structure of app/hooks/useHistory.ts but for TodoList domain
 */

import { useCallback, useEffect, useState } from "react"
import type { TodoDiff, TodoHistoryState, TodoList } from "~/types/todo"
import { applyTodoDiff, invertTodoDiff } from "~/utils/todo-diff"

/**
 * Maximum number of operations to keep in history
 * Prevents memory issues during long editing sessions
 */
const MAX_HISTORY_SIZE = 50

interface UseTodoHistoryOptions {
	initialList: TodoList
}

/**
 * Hook for managing TodoList history with undo/redo support
 *
 * Maintains three pieces of state:
 * - past: Stack of applied diffs (max 50)
 * - future: Stack of undone diffs (for redo)
 * - present: Current computed list state
 *
 * @param options.initialList - Initial list state
 * @returns History manager with undo/redo methods
 */
export function useTodoHistory({ initialList }: UseTodoHistoryOptions) {
	const [history, setHistory] = useState<TodoHistoryState>({
		past: [],
		future: [],
		present: initialList,
	})

	// Update present state when initialList changes (e.g., after server sync)
	useEffect(() => {
		setHistory((prev) => ({
			...prev,
			present: initialList,
		}))
	}, [initialList])

	/**
	 * Add a diff to history and apply it to the present state
	 * Clears the future stack (standard undo behavior)
	 * Enforces MAX_HISTORY_SIZE limit by removing oldest diff
	 */
	const addDiff = useCallback((diff: TodoDiff) => {
		setHistory((prev) => {
			const newList = applyTodoDiff(prev.present, diff)
			let newPast = [...prev.past, diff]

			// Enforce history size limit
			if (newPast.length > MAX_HISTORY_SIZE) {
				newPast = newPast.slice(newPast.length - MAX_HISTORY_SIZE)
			}

			return {
				past: newPast,
				future: [], // Clear redo stack on new operation
				present: newList,
			}
		})
	}, [])

	/**
	 * Undo the last operation
	 * Pops from past stack, pushes to future stack, applies inverted diff
	 */
	const undo = useCallback(() => {
		setHistory((prev) => {
			if (prev.past.length === 0) {
				// biome-ignore lint/suspicious/noConsole: Debug warning
				console.warn("Cannot undo: no operations in history")
				return prev
			}

			const lastDiff = prev.past[prev.past.length - 1]
			const invertedDiff = invertTodoDiff(lastDiff)
			const newList = applyTodoDiff(prev.present, invertedDiff)

			return {
				past: prev.past.slice(0, -1),
				future: [lastDiff, ...prev.future],
				present: newList,
			}
		})
	}, [])

	/**
	 * Redo the last undone operation
	 * Pops from future stack, pushes to past stack, applies diff
	 */
	const redo = useCallback(() => {
		setHistory((prev) => {
			if (prev.future.length === 0) {
				// biome-ignore lint/suspicious/noConsole: Debug warning
				console.warn("Cannot redo: no operations to redo")
				return prev
			}

			const nextDiff = prev.future[0]
			const newList = applyTodoDiff(prev.present, nextDiff)
			let newPast = [...prev.past, nextDiff]

			// Enforce history size limit
			if (newPast.length > MAX_HISTORY_SIZE) {
				newPast = newPast.slice(newPast.length - MAX_HISTORY_SIZE)
			}

			return {
				past: newPast,
				future: prev.future.slice(1),
				present: newList,
			}
		})
	}, [])

	/**
	 * Reset history to a new state (used on server conflict)
	 * Replaces entire history with server's history
	 *
	 * @param newList - New list state from server
	 * @param newHistory - New history stack from server
	 */
	const resetHistory = useCallback((newList: TodoList, newHistory: TodoDiff[]) => {
		setHistory({
			past: newHistory,
			future: [],
			present: newList,
		})
	}, [])

	/**
	 * Update the present list state without modifying history
	 * Used for syncing version numbers after successful operations
	 *
	 * @param newList - Updated list state
	 */
	const syncList = useCallback((newList: TodoList) => {
		setHistory((prev) => ({
			...prev,
			present: newList,
		}))
	}, [])

	/**
	 * Add a diff to history WITHOUT applying it to the list
	 * Used when the server has already applied the diff or for optimistic updates
	 *
	 * @param diff - Diff to add to history
	 */
	const addDiffToHistory = useCallback((diff: TodoDiff) => {
		setHistory((prev) => {
			let newPast = [...prev.past, diff]

			// Enforce history size limit
			if (newPast.length > MAX_HISTORY_SIZE) {
				newPast = newPast.slice(newPast.length - MAX_HISTORY_SIZE)
			}

			return {
				...prev,
				past: newPast,
				future: [], // Clear redo stack on new operation
			}
		})
	}, [])

	return {
		history,
		list: history.present,
		canUndo: history.past.length > 0,
		canRedo: history.future.length > 0,
		addDiff,
		addDiffToHistory,
		undo,
		redo,
		resetHistory,
		syncList,
	}
}
