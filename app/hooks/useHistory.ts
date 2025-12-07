/**
 * History management hook for undo/redo functionality
 * Manages a stack-based history with a 50-operation limit
 */

import { useCallback, useState, useEffect } from "react"
import type { Board, Tile, Imprint } from "~/types/board"
import type { AreaDiff, RowDiffBatch } from "~/types/diff"
import { applyAreaChangesBatch, applyRowChangesBatch, invertAreaDiff, invertRowDiffBatch } from "~/utils/diff"

/**
 * Maximum number of operations to keep in history
 * Prevents memory issues during long editing sessions
 */
const MAX_HISTORY_SIZE = 50

type BatchDiff = AreaDiff | RowDiffBatch

interface HistoryState {
	past: BatchDiff[]
	future: BatchDiff[]
	present: Board
}

interface UseHistoryOptions {
	initialBoard: Board
	tiles: Tile[]
}

/**
 * Hook for managing board history with undo/redo support
 *
 * Maintains three pieces of state:
 * - past: Stack of applied diffs (max 50)
 * - future: Stack of undone diffs (for redo)
 * - present: Current computed board state
 *
 * @param options.initialBoard - Initial board state
 * @param options.tiles - All available tiles (needed to apply diffs)
 * @returns History manager with undo/redo methods
 */
export function useHistory({ initialBoard, tiles }: UseHistoryOptions) {
	const [history, setHistory] = useState<HistoryState>({
		past: [],
		future: [],
		present: initialBoard,
	})

	// Helper to apply batch diffs
	const applyBatchDiff = useCallback(
		(board: Board, diff: BatchDiff): Board => {
			if (diff.meta.operationType === "PLACE_TILE" ||
			    diff.meta.operationType === "RESIZE_TILE" ||
			    diff.meta.operationType === "REMOVE_TILE" ||
			    diff.meta.operationType === "SWAP_TILE") {
				return applyAreaChangesBatch(board, diff as AreaDiff, tiles)
			}
			// Row operations
			return applyRowChangesBatch(board, diff as RowDiffBatch)
		},
		[tiles]
	)

	// Helper to invert batch diffs
	const invertBatchDiff = useCallback((diff: BatchDiff): BatchDiff => {
		if (diff.meta.operationType === "PLACE_TILE" ||
		    diff.meta.operationType === "RESIZE_TILE" ||
		    diff.meta.operationType === "REMOVE_TILE" ||
		    diff.meta.operationType === "SWAP_TILE") {
			return invertAreaDiff(diff as AreaDiff)
		}
		// Row operations
		return invertRowDiffBatch(diff as RowDiffBatch)
	}, [])

	// Update present state when initialBoard changes (e.g., after server sync)
	useEffect(() => {
		setHistory((prev) => ({
			...prev,
			present: initialBoard,
		}))
	}, [initialBoard])

	/**
	 * Add a diff to history and apply it to the present state
	 * Clears the future stack (standard undo behavior)
	 * Enforces MAX_HISTORY_SIZE limit by removing oldest diff
	 */
	const addDiff = useCallback(
		(diff: BatchDiff) => {
			setHistory((prev) => {
				const newBoard = applyBatchDiff(prev.present, diff)
				let newPast = [...prev.past, diff]

				// Enforce history size limit
				if (newPast.length > MAX_HISTORY_SIZE) {
					newPast = newPast.slice(newPast.length - MAX_HISTORY_SIZE)
				}

				return {
					past: newPast,
					future: [], // Clear redo stack on new operation
					present: newBoard,
				}
			})
		},
		[applyBatchDiff]
	)

	/**
	 * Undo the last operation
	 * Pops from past stack, pushes to future stack, applies inverted diff
	 */
	const undo = useCallback(() => {
		setHistory((prev) => {
			if (prev.past.length === 0) {
				console.warn("Cannot undo: no operations in history")
				return prev
			}

			const lastDiff = prev.past[prev.past.length - 1]
			const invertedDiff = invertBatchDiff(lastDiff)
			const newBoard = applyBatchDiff(prev.present, invertedDiff)

			return {
				past: prev.past.slice(0, -1),
				future: [lastDiff, ...prev.future],
				present: newBoard,
			}
		})
	}, [applyBatchDiff, invertBatchDiff])

	/**
	 * Redo the last undone operation
	 * Pops from future stack, pushes to past stack, applies diff
	 */
	const redo = useCallback(() => {
		setHistory((prev) => {
			if (prev.future.length === 0) {
				console.warn("Cannot redo: no operations to redo")
				return prev
			}

			const nextDiff = prev.future[0]
			const newBoard = applyBatchDiff(prev.present, nextDiff)
			let newPast = [...prev.past, nextDiff]

			// Enforce history size limit
			if (newPast.length > MAX_HISTORY_SIZE) {
				newPast = newPast.slice(newPast.length - MAX_HISTORY_SIZE)
			}

			return {
				past: newPast,
				future: prev.future.slice(1),
				present: newBoard,
			}
		})
	}, [applyBatchDiff])

	/**
	 * Reset history to a new state (used on server conflict)
	 * Replaces entire history with server's history
	 *
	 * @param newBoard - New board state from server
	 * @param newHistory - New history stack from server
	 */
	const resetHistory = useCallback((newBoard: Board, newHistory: BatchDiff[]) => {
		setHistory({
			past: newHistory,
			future: [],
			present: newBoard,
		})
	}, [])

	/**
	 * Update the present board state without modifying history
	 * Used for syncing version numbers after successful operations
	 *
	 * @param newBoard - Updated board state
	 */
	const syncBoard = useCallback((newBoard: Board) => {
		setHistory((prev) => ({
			...prev,
			present: newBoard,
		}))
	}, [])

	/**
	 * Add a diff to history WITHOUT applying it to the board
	 * Used when the server has already applied the diff
	 *
	 * @param diff - Diff to add to history
	 */
	const addDiffToHistory = useCallback((diff: BatchDiff) => {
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
		board: history.present,
		canUndo: history.past.length > 0,
		canRedo: history.future.length > 0,
		addDiff,
		addDiffToHistory,
		undo,
		redo,
		resetHistory,
		syncBoard,
	}
}
