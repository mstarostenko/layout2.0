/**
 * History management hook for undo/redo functionality
 * Manages a stack-based history with a 50-operation limit
 * Stores only change lists, not board snapshots
 */

import { useCallback, useState } from "react"
import type { AreaChange } from "~/features/board/actions/tileAreas/diff"
import type { RowChange } from "~/features/board/actions/rows/diff"
import { invertCommit as invertAreaChange } from "~/features/board/actions/tileAreas/diff"
import { invertCommit as invertRowChange } from "~/features/board/actions/rows/diff"

/**
 * Maximum number of operations to keep in history
 * Prevents memory issues during long editing sessions
 */
const MAX_HISTORY_SIZE = 50

type BatchDiff = AreaChange | RowChange

interface HistoryState {
	past: BatchDiff[]
	future: BatchDiff[]
}

interface UseHistoryReturn {
	history: {
		past: BatchDiff[]
		future: BatchDiff[]
	}
	canUndo: boolean
	canRedo: boolean
	addDiffToHistory: (diff: BatchDiff) => void
	resetHistory: (serverHistory?: BatchDiff[]) => void
	undo: () => BatchDiff | null
	redo: () => BatchDiff | null
}

/**
 * History management hook
 * Maintains only lists of changes for undo/redo operations
 */
export function useHistory(): UseHistoryReturn {
	const [history, setHistory] = useState<HistoryState>({
		past: [],
		future: [],
	})

	/**
	 * Add a diff to history
	 */
	const addDiffToHistory = useCallback((diff: BatchDiff) => {
		setHistory((prev) => {
			const newPast = [...prev.past, diff].slice(-MAX_HISTORY_SIZE)
			return {
				past: newPast,
				future: [], // Clear future when new operation is added
			}
		})
	}, [])

	/**
	 * Reset history with server state
	 * Used after conflicts or when syncing with server
	 */
	const resetHistory = useCallback((serverHistory?: BatchDiff[]) => {
		setHistory({
			past: serverHistory || [],
			future: [],
		})
	}, [])

	/**
	 * Undo the last operation
	 * Returns the inverted diff to apply
	 */
	const undo = useCallback((): BatchDiff | null => {
		let diffToUndo: BatchDiff | null = null

		setHistory((prev) => {
			if (prev.past.length === 0) return prev

			const previousDiff = prev.past[prev.past.length - 1]
			const newPast = prev.past.slice(0, -1)

			// Invert the diff based on operation type
			if (
				previousDiff.meta.operationType === "PLACE_TILE" ||
				previousDiff.meta.operationType === "RESIZE_TILE" ||
				previousDiff.meta.operationType === "REMOVE_TILE" ||
				previousDiff.meta.operationType === "SWAP_TILE"
			) {
				diffToUndo = invertAreaChange(previousDiff as AreaChange)
			} else {
				diffToUndo = invertRowChange(previousDiff as RowChange)
			}

			return {
				past: newPast,
				future: [previousDiff, ...prev.future],
			}
		})

		return diffToUndo
	}, [])

	/**
	 * Redo the last undone operation
	 * Returns the diff to apply
	 */
	const redo = useCallback((): BatchDiff | null => {
		let diffToRedo: BatchDiff | null = null

		setHistory((prev) => {
			if (prev.future.length === 0) return prev

			const nextDiff = prev.future[0]
			const newFuture = prev.future.slice(1)

			diffToRedo = nextDiff

			return {
				past: [...prev.past, nextDiff],
				future: newFuture,
			}
		})

		return diffToRedo
	}, [])

	return {
		history: {
			past: history.past,
			future: history.future,
		},
		canUndo: history.past.length > 0,
		canRedo: history.future.length > 0,
		addDiffToHistory,
		resetHistory,
		undo,
		redo,
	}
}
