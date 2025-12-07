/**
 * History management hook for undo/redo functionality
 * Manages a stack-based history with a 50-operation limit
 */

import { useCallback, useState, useEffect } from "react"
import type { Board, Tile, Imprint } from "~/types/board"
import type { AreaChange, RowChange } from "~/types/diff"
import { applyAreaChangesBatch, applyRowChangesBatch, invertAreaChange, invertRowChange } from "~/utils/diff"

/**
 * Maximum number of operations to keep in history
 * Prevents memory issues during long editing sessions
 */
const MAX_HISTORY_SIZE = 50

type BatchDiff = AreaChange | RowChange

interface HistoryState {
	past: BatchDiff[]
	future: BatchDiff[]
	present: Board
}

interface UseHistoryOptions {
	initialBoard: Board
	tiles: Tile[]
}

interface UseHistoryReturn {
	board: Board
	history: {
		past: BatchDiff[]
		future: BatchDiff[]
	}
	canUndo: boolean
	canRedo: boolean
	addDiffToHistory: (diff: BatchDiff) => void
	resetHistory: (board: Board, serverHistory?: BatchDiff[]) => void
	undo: () => void
	redo: () => void
}

/**
 * History management hook
 * Maintains a local history stack for undo/redo operations
 */
export function useHistory({ initialBoard, tiles }: UseHistoryOptions): UseHistoryReturn {
	const [history, setHistory] = useState<HistoryState>({
		past: [],
		future: [],
		present: initialBoard,
	})

	// Apply a batch diff to the board
	const applyBatchDiff = useCallback(
		(board: Board, diff: BatchDiff): Board => {
			if (diff.meta.operationType === "PLACE_TILE" ||
			    diff.meta.operationType === "RESIZE_TILE" ||
			    diff.meta.operationType === "REMOVE_TILE" ||
			    diff.meta.operationType === "SWAP_TILE") {
				return applyAreaChangesBatch(board, diff as AreaChange, tiles)
			}
			// Row operations
			return applyRowChangesBatch(board, diff as RowChange)
		},
		[tiles]
	)

	// Helper to invert batch diffs
	const invertBatchDiff = useCallback((diff: BatchDiff): BatchDiff => {
		if (diff.meta.operationType === "PLACE_TILE" ||
		    diff.meta.operationType === "RESIZE_TILE" ||
		    diff.meta.operationType === "REMOVE_TILE" ||
		    diff.meta.operationType === "SWAP_TILE") {
			return invertAreaChange(diff as AreaChange)
		}
		// Row operations
		return invertRowChange(diff as RowChange)
	}, [])

	// Update present state when initialBoard changes (e.g., after server sync)
	useEffect(() => {
		setHistory((prev) => ({
			...prev,
			present: initialBoard,
		}))
	}, [initialBoard])

	/**
	 * Add a diff to history (for redo stack building)
	 */
	const addDiffToHistory = useCallback((diff: BatchDiff) => {
		setHistory((prev) => {
			const newPast = [...prev.past, diff].slice(-MAX_HISTORY_SIZE)
			return {
				past: newPast,
				future: [], // Clear future when new operation is added
				present: prev.present,
			}
		})
	}, [])

	/**
	 * Reset history with server state
	 * Used after conflicts or when syncing with server
	 */
	const resetHistory = useCallback((board: Board, serverHistory?: BatchDiff[]) => {
		setHistory({
			past: serverHistory || [],
			future: [],
			present: board,
		})
	}, [])

	/**
	 * Undo the last operation
	 */
	const undo = useCallback(() => {
		setHistory((prev) => {
			if (prev.past.length === 0) return prev

			const previousDiff = prev.past[prev.past.length - 1]
			const newPast = prev.past.slice(0, -1)

			// Invert the diff to undo
			const invertedDiff = invertBatchDiff(previousDiff)

			// Apply inverted diff to present
			const newPresent = applyBatchDiff(prev.present, invertedDiff)

			return {
				past: newPast,
				future: [previousDiff, ...prev.future],
				present: newPresent,
			}
		})
	}, [applyBatchDiff, invertBatchDiff])

	/**
	 * Redo the last undone operation
	 */
	const redo = useCallback(() => {
		setHistory((prev) => {
			if (prev.future.length === 0) return prev

			const nextDiff = prev.future[0]
			const newFuture = prev.future.slice(1)

			// Apply the diff
			const newPresent = applyBatchDiff(prev.present, nextDiff)

			return {
				past: [...prev.past, nextDiff],
				future: newFuture,
				present: newPresent,
			}
		})
	}, [applyBatchDiff])

	return {
		board: history.present,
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
