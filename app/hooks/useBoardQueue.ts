/**
 * =============================================================================
 * useBoardQueue - Operation Queue for Sequential Execution & Conflict Resolution
 * =============================================================================
 *
 * ARCHITECTURE OVERVIEW:
 * ----------------------
 * This hook implements a client-side operation queue that ensures sequential
 * execution of board mutations while providing instant optimistic UI updates.
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                         POSITIVE PATH FLOW                           │
 * ├─────────────────────────────────────────────────────────────────────┤
 * │                                                                       │
 * │  1. User Action (placeTile/resizeTile/undo/redo)                    │
 * │     ↓                                                                 │
 * │  2. enqueueOperation(diff, source)                                   │
 * │     • Add operation to queue (status: PENDING)                       │
 * │     • Add to history immediately (if source = USER)                  │
 * │     ↓                                                                 │
 * │  3. useMemo: Compute Optimistic State                               │
 * │     • Apply ALL pending/processing diffs to base imprint            │
 * │     • User sees changes INSTANTLY                                    │
 * │     ↓                                                                 │
 * │  4. useEffect: Queue Processor                                       │
 * │     • Pick first PENDING operation                                   │
 * │     • Mark as PROCESSING                                             │
 * │     • Call GraphQL mutation                                          │
 * │     ↓                                                                 │
 * │  5. GraphQL Response (ok: true)                                      │
 * │     • Update imprint with server version                             │
 * │     • Remove operation from queue                                    │
 * │     • Process next operation                                         │
 * │                                                                       │
 * │  ✅ Result: UI updated optimistically, server state synced           │
 * │                                                                       │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                       CONFLICT PATH FLOW                             │
 * ├─────────────────────────────────────────────────────────────────────┤
 * │                                                                       │
 * │  1-4. Same as Positive Path                                          │
 * │     ↓                                                                 │
 * │  5. GraphQL Response (ok: false) - Version Mismatch!                │
 * │     • Server was modified by another user                            │
 * │     • Server returns latestImprint & latestHistory                   │
 * │     ↓                                                                 │
 * │  6. handleConflict()                                                 │
 * │     • Clear ENTIRE queue (discard all pending operations)           │
 * │     • Reset imprint to server state                                  │
 * │     • Reset history to server history                                │
 * │     • Show conflict notification toast                               │
 * │     ↓                                                                 │
 * │  ❌ Result: User's pending changes reverted, board shows server truth │
 * │                                                                       │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * KEY FEATURES:
 * -------------
 * • Sequential Execution: Operations execute one-at-a-time (prevents race conditions)
 * • Optimistic Updates: Instant UI feedback via useMemo-computed state
 * • Conflict Resolution: Clear queue on version mismatch, reset to server state
 * • Undo/Redo Support: Undo/redo operations enqueued like regular operations
 * • Finite History: Operations added to history immediately, not on completion
 *
 * DATA STRUCTURES:
 * ----------------
 * • QueuedOperation: { id, diff, status, source }
 *   - id: Unique identifier for tracking/removal
 *   - diff: TileDiff with before/after state
 *   - status: PENDING → PROCESSING → (removed on success)
 *   - source: USER | UNDO | REDO (determines history behavior)
 *
 * • Imprint: { board, pool }
 *   - board: Current board state with version number
 *   - pool: Available tiles not placed on board
 *
 * CRITICAL INVARIANTS:
 * --------------------
 * 1. Always use imprint.board.version (server version), never optimistic version
 * 2. Only one operation PROCESSING at a time (isProcessing semaphore)
 * 3. USER operations add to history immediately when enqueued
 * 4. UNDO/REDO operations modify history but don't re-add to history on completion
 * 5. On conflict: clear queue BEFORE resetting isProcessing flag
 *
 */

import React, { useEffect, useState } from "react";
import { useLoaderData } from "react-router";
import type { Board, Dimensions, Imprint, Position, Tile } from "~/types/board";
import type { TileDiff } from "~/types/diff";
import type { loader } from "~/routes/board.$boardId";
import { useHistory } from "./useHistory";
import {
  applyDiff,
  createPlaceTileDiff,
  createResizeTileDiff,
  stripTypename,
} from "~/utils/diff";
import { graphqlRequest } from "~/server/graphql";
import { APPLY_DIFF_MUTATION } from "~/graphql/queries";

/* ============================================================================
   TYPES
============================================================================ */

/**
 * Queued operation awaiting execution
 */
interface QueuedOperation {
  id: string; // Unique identifier for tracking and removal
  diff: TileDiff; // The operation to execute
  status: "PENDING" | "PROCESSING";
  source: "USER" | "UNDO" | "REDO"; // Determines history behavior
}

/**
 * Hook options
 */
interface UseBoardQueueOptions {
  boardId: string;
  onConflict?: (serverBoard: Board, serverHistory: TileDiff[]) => void;
}

/* ============================================================================
   HELPER FUNCTIONS
============================================================================ */

/**
 * Apply a diff to an imprint (board + pool)
 * Updates both board state and pool based on before/after null values
 *
 * @param imprint - Current imprint state
 * @param diff - Diff to apply
 * @returns New imprint with diff applied
 */
function applyDiffToImprint(imprint: Imprint, diff: TileDiff): Imprint {
  // Update pool based on before/after state
  // The operationType field is descriptive, but before/after null values determine behavior
  let newPool = imprint.pool;

  if (diff.after === null) {
    // Delete operation: tile removed from board, add back to pool
    const tile: Tile = {
      id: diff.tileId,
      boardId: null,
      position: null,
      size: diff.before?.size as any,
    };
    newPool = [...imprint.pool, tile];
  } else if (diff.before === null) {
    // Insert operation: tile added to board, remove from pool
    newPool = imprint.pool.filter((t) => t.id !== diff.tileId);
  }
  // Update operations (resize/move) don't affect pool

  // Apply diff to board
  const newBoard = applyDiff(imprint.board, diff, newPool);

  return {
    ...imprint,
    board: newBoard,
    pool: newPool,
  };
}

/* ============================================================================
   MAIN HOOK
============================================================================ */

/**
 * Hook for managing board state with operation queue
 *
 * Features:
 * - useMemo for computing optimistic state from pending diffs
 * - Sequential operation execution (one at a time)
 * - Conflict resolution (clear entire queue on conflict)
 * - Diff-based history for undo/redo
 *
 * @param options.boardId - ID of the board to manage
 * @param options.onConflict - Callback when server rejects optimistic update
 * @returns Board state and operations
 */
export function useBoardQueue({ boardId, onConflict }: UseBoardQueueOptions) {
  // Get data from loader (server-side fetched)
  const loaderData = useLoaderData<typeof loader>();

  // Server state (source of truth)
  const [imprint, setImprint] = useState<Imprint>(loaderData.imprint);

  // Operation queue (FIFO)
  const [queue, setQueue] = useState<QueuedOperation[]>([]);

  // Processing flag (prevents concurrent processing)
  const [isProcessing, setIsProcessing] = useState(false);

  // Conflict message for UI
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  // Sync with loader data when it changes (page navigation, etc)
  useEffect(() => {
    setImprint(loaderData.imprint);
  }, [loaderData.imprint]);

  // Compute optimistic state by applying all pending queue diffs
  // This runs on every render when queue changes
  const optimisticImprint = React.useMemo(() => {
    const pendingDiffs = queue
      .filter((op) => op.status === "PENDING" || op.status === "PROCESSING")
      .map((op) => op.diff);

    let result = imprint;
    for (const diff of pendingDiffs) {
      result = applyDiffToImprint(result, diff);
    }

    return result;
  }, [imprint, queue]);

  // History management
  // Use ALL tiles (both in pool and on board) for applyDiff
  const allTiles = [
    ...optimisticImprint.pool,
    ...optimisticImprint.board.cells
      .filter((c) => c.tile)
      .map((c) => c.tile as Tile),
  ];

  const historyManager = useHistory({
    initialBoard: imprint.board,
    tiles: allTiles,
  });

  /* ========================================================================
	   QUEUE PROCESSOR
	======================================================================== */

  /**
   * Queue processor - runs whenever queue or isProcessing changes
   * Picks up the first PENDING operation and processes it
   */
  useEffect(() => {
    const pendingOps = queue.filter((op) => op.status === "PENDING");

    // Don't process if already processing or no pending ops
    if (isProcessing || pendingOps.length === 0) {
      return;
    }

    // Process first pending operation
    processOperation(pendingOps[0]);
  }, [queue, isProcessing]);

  /* ========================================================================
	   PROCESS OPERATION
	======================================================================== */

  /**
   * Process a single operation from the queue
   * Sends GraphQL mutation and handles success/conflict
   *
   * @param operation - Operation to process
   */
  const processOperation = async (operation: QueuedOperation) => {
    setIsProcessing(true);

    // Mark operation as PROCESSING in queue
    setQueue((prev) =>
      prev.map((op) =>
        op.id === operation.id ? { ...op, status: "PROCESSING" as const } : op,
      ),
    );

    try {
      // Artificial delay for testing (keep for demo purposes)
      const ARTIFICIAL_DELAY_MS = 2000;
      if (ARTIFICIAL_DELAY_MS > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, ARTIFICIAL_DELAY_MS),
        );
      }

      // Call server via GraphQL
      const response = await graphqlRequest<{ applyDiff: any }>(
        APPLY_DIFF_MUTATION,
        {
          input: {
            imprintId: boardId,
            version: imprint.board.version, // ⚠️ CRITICAL: Use server version!
            diff: {
              tileId: operation.diff.tileId,
              before: stripTypename(operation.diff.before),
              after: stripTypename(operation.diff.after),
              operationType: operation.diff.operationType,
            },
          },
        },
      );

      // SUCCESS PATH
      if (response.applyDiff.ok) {
        // Check if operation is still in queue (might have been cancelled by user)
        setQueue((prev) => {
          const stillInQueue = prev.some((op) => op.id === operation.id);

          if (!stillInQueue) {
            // Operation was cancelled while in flight, ignore the response
            setIsProcessing(false);
            return prev;
          }

          // Operation still in queue, apply the response
          // Update server state with new version
          setImprint(response.applyDiff.latestImprint);

          // History was already updated when operation was enqueued
          // No need to add to history again here

          // Allow next operation
          setIsProcessing(false);

          // Remove from queue
          return prev.filter((op) => op.id !== operation.id);
        });
      } else {
        // CONFLICT/FAILURE PATH (ok: false)
        // Check if server provided latestImprint (conflict case)
        if (response.applyDiff.latestImprint) {
          handleConflict({
            latestImprint: response.applyDiff.latestImprint,
            latestHistory: response.applyDiff.latestHistory || [],
          });
        } else {
          // Other failure without latestImprint
          // Clear queue and allow retry
          setQueue([]);
          setIsProcessing(false);
        }
      }
    } catch (error: any) {
      // EXCEPTION PATH (network error, GraphQL error, etc)
      // Check if error contains conflict info
      if (error.response?.errors?.[0]?.extensions?.latestImprint) {
        handleConflict(error.response.errors[0].extensions);
      } else {
        // Other errors - clear queue and reset
        setQueue([]);
        setIsProcessing(false);
      }
    }
  };

  /* ========================================================================
	   CONFLICT RESOLUTION
	======================================================================== */

  /**
   * Handle conflict when server rejects operation
   * Clears ENTIRE queue and resets to server state
   *
   * @param extensions - Error extensions from GraphQL response
   */
  const handleConflict = (extensions: any) => {
    const latestImprint = extensions.latestImprint;
    const latestHistory = extensions.latestHistory || [];

    // Clear ENTIRE queue
    setQueue([]);

    // Reset to server state
    setImprint(latestImprint);

    // Reset history
    historyManager.resetHistory(latestImprint.board, latestHistory);

    // Show conflict message
    setConflictMessage(
      "Board was modified by another user. Your pending changes have been reverted.",
    );

    // Allow new operations
    setIsProcessing(false);

    // Notify parent
    onConflict?.(latestImprint.board, latestHistory);

    // Auto-dismiss after 5s
    setTimeout(() => setConflictMessage(null), 5000);
  };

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
    diff: TileDiff,
    source: "USER" | "UNDO" | "REDO" = "USER",
  ) => {
    // Add USER operations to history immediately (optimistic history)
    // This allows undo/redo to work even while operation is still processing
    if (source === "USER") {
      historyManager.addDiffToHistory(diff);
    }

    const operation: QueuedOperation = {
      id: crypto.randomUUID(),
      diff,
      status: "PENDING",
      source,
    };

    // Add to queue - this will trigger useMemo to recompute optimistic state
    setQueue((prev) => [...prev, operation]);
  };

  /* ========================================================================
	   PUBLIC API
	======================================================================== */

  /**
   * Place a tile from TileExplorer onto the board
   * Pool update is handled automatically by useMemo
   */
  const placeTile = async (tileId: string, position: Position) => {
    // Use optimistic pool to find tile (in case it was just added optimistically)
    const tile = optimisticImprint.pool.find((t) => t.id === tileId);
    if (!tile) {
      return;
    }

    const diff = createPlaceTileDiff(tile, position, boardId);
    enqueueOperation(diff);
  };

  /**
   * Resize a tile at its current position
   */
  const resizeTile = async (tileId: string, newSize: Dimensions) => {
    // Find the tile from board cells
    const placedTile = historyManager.board.cells.find(
      (cell) => cell.tile?.id === tileId,
    )?.tile;

    if (!placedTile) {
      return;
    }

    const diff = createResizeTileDiff(placedTile, newSize);
    enqueueOperation(diff);
  };

  /**
   * Undo the last operation
   *
   * Takes the most recent operation from history, shifts it to future (undo),
   * and enqueues the inverse operation to send to server.
   */
  const undo = () => {
    if (historyManager.history.past.length === 0) {
      return;
    }

    // Get the last operation from history
    const diffToUndo =
      historyManager.history.past[historyManager.history.past.length - 1];

    // Invert the diff (swap before and after)
    const invertedDiff: TileDiff = {
      ...diffToUndo,
      before: diffToUndo.after,
      after: diffToUndo.before,
    };

    // Update history immediately (shift past -> future)
    // This is reflected in UI immediately
    historyManager.undo();

    // Enqueue the inverted operation as UNDO to send to server
    // (won't be added to history again because source !== "USER")
    enqueueOperation(invertedDiff, "UNDO");
  };

  /**
   * Redo the last undone operation
   * Redo operations go through the queue like any other operation
   * They will be processed sequentially with proper conflict resolution
   */
  const redo = () => {
    if (historyManager.history.future.length === 0) {
      return;
    }

    const nextDiff = historyManager.history.future[0];

    // Update local history first (optimistic)
    historyManager.redo();

    // Enqueue the operation as REDO (won't be added to history again)
    enqueueOperation(nextDiff, "REDO");
  };

  /* ========================================================================
	   RETURN
	======================================================================== */

  // Calculate queue length (pending + processing operations)
  const queueLength = queue.filter(
    (op) => op.status === "PENDING" || op.status === "PROCESSING",
  ).length;

  const hasQueuedOperations = queueLength > 0;

  return {
    // State (optimistic - computed from queue)
    board: optimisticImprint.board,
    pool: optimisticImprint.pool,

    // Queue info
    queueLength,
    hasQueuedOperations,

    // Status
    conflictMessage,

    // Operations
    placeTile,
    resizeTile,

    // History (undo/redo go through queue naturally)
    undo,
    redo,
    canUndo: historyManager.canUndo,
    canRedo: historyManager.canRedo,
  };
}
