/**
 * Hook for managing optimistic updates with conflict resolution
 * Handles operation queue, version tracking, and out-of-order responses
 */

import { useCallback, useRef, useState } from "react"
import type { Board } from "~/types/board"
import type { OperationInput, OperationStatus, OperationType, QueuedOperation } from "~/types/operations"

interface UseOptimisticUpdatesOptions {
	/**
	 * Callback when a conflict is detected
	 */
	onConflict?: (serverBoard: Board, conflictInfo: unknown) => void

	/**
	 * Callback when an operation succeeds
	 */
	onSuccess?: (board: Board) => void

	/**
	 * Callback when an operation fails
	 */
	onError?: (error: Error, operation: QueuedOperation) => void
}

interface OptimisticState {
	/**
	 * Last confirmed state from server
	 */
	serverState: Board | null

	/**
	 * Current optimistic state (what user sees)
	 */
	optimisticState: Board | null

	/**
	 * Queue of pending operations
	 */
	pendingOperations: QueuedOperation[]

	/**
	 * Client-side sequence counter
	 */
	sequence: number
}

export function useOptimisticUpdates(options: UseOptimisticUpdatesOptions = {}) {
	const { onConflict, onSuccess, onError } = options

	const [state, setState] = useState<OptimisticState>({
		serverState: null,
		optimisticState: null,
		pendingOperations: [],
		sequence: 0,
	})

	// Use ref to track latest sequence to avoid stale closures
	const sequenceRef = useRef(0)

	/**
	 * Initialize state with server data
	 */
	const initialize = useCallback((board: Board) => {
		setState({
			serverState: board,
			optimisticState: board,
			pendingOperations: [],
			sequence: 0,
		})
		sequenceRef.current = 0
	}, [])

	/**
	 * Generate a unique client request ID
	 */
	const generateRequestId = useCallback(() => {
		return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
	}, [])

	/**
	 * Queue an operation and apply optimistic update
	 */
	const queueOperation = useCallback(
		(type: OperationType, input: OperationInput, optimisticApply: (board: Board) => Board) => {
			setState((prev) => {
				if (!prev.optimisticState) {
					throw new Error("Cannot queue operation: board not initialized")
				}

				const sequence = sequenceRef.current + 1
				sequenceRef.current = sequence

				const operation: QueuedOperation = {
					id: input.clientRequestId,
					sequence,
					type,
					input,
					status: "PENDING" as OperationStatus,
					timestamp: Date.now(),
					retryCount: 0,
				}

				// Apply optimistic update
				const newOptimisticState = optimisticApply(prev.optimisticState)

				return {
					...prev,
					optimisticState: newOptimisticState,
					pendingOperations: [...prev.pendingOperations, operation],
					sequence,
				}
			})
		},
		[]
	)

	/**
	 * Handle successful operation response
	 */
	const handleSuccess = useCallback(
		(clientRequestId: string, serverBoard: Board) => {
			setState((prev) => {
				// Find the operation
				const operation = prev.pendingOperations.find((op) => op.id === clientRequestId)

				if (!operation) {
					// Operation not found, might have been cleared already
					return prev
				}

				// Check if this response is outdated (out-of-order response)
				const hasNewerPending = prev.pendingOperations.some((op) => op.sequence > operation.sequence)

				if (hasNewerPending) {
					// Ignore outdated response, wait for the latest one
					return prev
				}

				// Remove operation from queue
				const newPendingOps = prev.pendingOperations.filter((op) => op.id !== clientRequestId)

				// If no more pending operations, sync with server state
				if (newPendingOps.length === 0) {
					onSuccess?.(serverBoard)
					return {
						...prev,
						serverState: serverBoard,
						optimisticState: serverBoard,
						pendingOperations: [],
					}
				}

				// Still have pending operations, update server state but keep optimistic
				return {
					...prev,
					serverState: serverBoard,
					pendingOperations: newPendingOps,
				}
			})
		},
		[onSuccess]
	)

	/**
	 * Handle conflict (version mismatch)
	 */
	const handleConflict = useCallback(
		(_clientRequestId: string, serverBoard: Board, conflictInfo: unknown) => {
			setState((prev) => {
				// Clear all pending operations on conflict
				// This is simpler than trying to rebase
				onConflict?.(serverBoard, conflictInfo)

				return {
					...prev,
					serverState: serverBoard,
					optimisticState: serverBoard,
					pendingOperations: [],
				}
			})

			// Reset sequence
			sequenceRef.current = 0
		},
		[onConflict]
	)

	/**
	 * Handle operation error
	 */
	const handleError = useCallback(
		(clientRequestId: string, error: Error) => {
			setState((prev) => {
				const operation = prev.pendingOperations.find((op) => op.id === clientRequestId)

				if (!operation) return prev

				onError?.(error, operation)

				// Remove failed operation from queue
				const newPendingOps = prev.pendingOperations.filter((op) => op.id !== clientRequestId)

				// If this was the last operation, rollback to server state
				if (newPendingOps.length === 0 && prev.serverState) {
					return {
						...prev,
						optimisticState: prev.serverState,
						pendingOperations: [],
					}
				}

				return {
					...prev,
					pendingOperations: newPendingOps,
				}
			})
		},
		[onError]
	)

	/**
	 * Handle real-time update from subscription
	 */
	const handleSubscriptionUpdate = useCallback((serverBoard: Board) => {
		setState((prev) => {
			// Only apply if version is newer than our server state
			if (prev.serverState && serverBoard.version <= prev.serverState.version) {
				return prev
			}

			// If we have pending operations, keep optimistic state
			if (prev.pendingOperations.length > 0) {
				return {
					...prev,
					serverState: serverBoard,
					// Keep optimistic state as-is
				}
			}

			// No pending operations, fully sync
			return {
				...prev,
				serverState: serverBoard,
				optimisticState: serverBoard,
			}
		})
	}, [])

	/**
	 * Clear all pending operations (useful for error recovery)
	 */
	const clearPending = useCallback(() => {
		setState((prev) => ({
			...prev,
			optimisticState: prev.serverState,
			pendingOperations: [],
		}))
		sequenceRef.current = 0
	}, [])

	return {
		// Current states
		serverState: state.serverState,
		optimisticState: state.optimisticState,
		pendingOperations: state.pendingOperations,
		hasPending: state.pendingOperations.length > 0,

		// Actions
		initialize,
		generateRequestId,
		queueOperation,
		handleSuccess,
		handleConflict,
		handleError,
		handleSubscriptionUpdate,
		clearPending,
	}
}
