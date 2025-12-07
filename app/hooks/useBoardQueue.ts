/**
 * useBoardQueue - Operation Queue for Sequential Execution & Conflict Resolution
 *
 * Mirrors the architecture of useTodoQueue but for Board domain.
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
 * useBoardQueue Hook
 *     ↓ useFetcher().submit()
 * Route Action (BFF layer)
 *     ↓ graphqlRequest()
 * NestJS GraphQL API
 * ```
 *
 * ## Data Flow
 * ```
 * User Action (placeTile/resizeTile/etc)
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
 *         │   ├→ Update imprint state + ref version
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
 *
 * ## Imprint Structure
 * Board uses Imprint {board, pool} instead of simple list:
 * - board: Current board state with version and cells
 * - pool: Available tiles not placed on board
 * Optimistic updates affect both board and pool simultaneously.
 */

import React, { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import type { Board, Dimensions, Imprint, Position, Row, Tile } from "~/types/board";
import type {
  AreaDiff,
  RowDiffBatch,
  TileAreaSize,
  CellPosition,
} from "~/types/diff";
import { DiffSource, dimensionsToSize } from "~/types/diff";
import type { loader } from "~/routes/board.$boardId";
import type { action } from "~/routes/demo/queue/board.$boardId";
import { useHistory } from "./useHistory";
import {
  stripTypename,
  applyAreaChangesBatch,
  applyRowChangesBatch,
  invertAreaDiff,
  invertRowDiffBatch,
  createPlaceAreaDiff,
  createRemoveAreaDiff,
  createResizeAreaDiff,
  createSwapAreasDiff,
  createInsertRowDiff,
  createRemoveRowDiff,
} from "~/utils/diff";

/* ============================================================================
   DEV UTILITIES
============================================================================ */

/**
 * Development-only logging utility
 * Logs are stripped from production builds
 */
const devLog = (message: string, data?: unknown) => {
  if (import.meta.env.DEV) {
    // biome-ignore lint/suspicious/noConsole: Dev-only logging
    console.log(message, data);
  }
};

/* ============================================================================
   TYPES
============================================================================ */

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
 * Queue context holds synchronous state for race condition prevention.
 *
 * Why refs instead of state?
 * - State updates are async (batched in React 19)
 * - Refs update synchronously (immediately)
 * - Critical for preventing double-processing when fetcher.submit()
 *   triggers re-render before state commits
 *
 * Fields:
 * - latestVersion: Track board version synchronously for correct OCC
 * - processingOpId: Guard against processing multiple ops simultaneously
 * - lastProcessedResponseId: Prevent re-processing same fetcher.data
 */
interface QueueContext {
  latestVersion: number;
  processingOpId: string | null;
  lastProcessedResponseId: string | null;
}

/**
 * Queued operation awaiting execution
 * Uses batch operations only
 */
interface QueuedOperation {
  id: string; // Unique identifier for tracking and removal
  diff: AreaDiff | RowDiffBatch; // The operation to execute
  status: OperationStatus;
  source: DiffSource; // Determines history behavior (USER, UNDO, REDO)
}

/**
 * Hook options
 */
interface UseBoardQueueOptions {
  boardId: string;
  onConflict?: (serverBoard: Board, serverHistory: (AreaDiff | RowDiffBatch)[]) => void;
}

/* ============================================================================
   HELPER FUNCTIONS
============================================================================ */

/**
 * Apply batch diff to an imprint (board + pool)
 * Updates both board state and pool based on diff type
 *
 * For AreaDiff:
 * - before=null: tile added to board, remove from pool
 * - after=null: tile removed from board, add back to pool
 * - both present: tile moved/resized, pool unchanged
 *
 * For RowDiffBatch:
 * - Pool updated when removing rows (tiles moved back to pool)
 * - Board structure changes
 *
 * @param imprint - Current imprint state
 * @param diff - Batch diff to apply (AreaDiff or RowDiffBatch)
 * @returns New imprint with diff applied
 */
function applyBatchDiffToImprint(imprint: Imprint, diff: AreaDiff | RowDiffBatch): Imprint {
  // Compute all tiles BEFORE modifying pool (needed for validation)
  const allTiles = [
    ...imprint.pool,
    ...imprint.board.cells
      .filter((c) => c.tile)
      .map((c) => c.tile as Tile),
  ];

  let newPool = imprint.pool;
  let newBoard = imprint.board;

  // Handle AreaDiff (batch area operations)
  if (
    diff.meta.operationType === "PLACE_TILE" ||
    diff.meta.operationType === "RESIZE_TILE" ||
    diff.meta.operationType === "REMOVE_TILE" ||
    diff.meta.operationType === "SWAP_TILE"
  ) {
    const areaDiff = diff as AreaDiff;

    // Update pool for each change
    for (const change of areaDiff.diff) {
      if (change.after === null) {
        // REMOVE operation: tile removed from board, add back to pool
        const tileInBoard = imprint.board.cells.find(
          (c) => c.tile?.id === change.tileId,
        )?.tile;
        if (tileInBoard) {
          const tile: Tile = {
            ...tileInBoard,
            boardId: null,
            position: null,
          };
          newPool = [...newPool, tile];
        }
      } else if (change.before === null) {
        // PLACE operation: tile added to board, remove from pool
        newPool = newPool.filter((t) => t.id !== change.tileId);
      }
      // UPDATE operations (resize/move) don't affect pool
    }

    // Apply batch to board (use allTiles from BEFORE pool modification)
    newBoard = applyAreaChangesBatch(imprint.board, areaDiff, allTiles);

    return {
      ...imprint,
      board: newBoard,
      pool: newPool,
    };
  }

  // Handle RowDiffBatch (batch row operations)
  if (diff.meta.operationType === "INSERT_ROW" || diff.meta.operationType === "REMOVE_ROW") {
    const rowDiff = diff as RowDiffBatch;

    // Update pool for REMOVE_ROW operations
    if (diff.meta.operationType === "REMOVE_ROW") {
      for (const change of rowDiff.diff) {
        // Find all tiles in the row being removed
        const tilesInRow = imprint.board.cells
          .filter((c) => c.rowId === change.rowId && c.tile !== null)
          .map((c) => c.tile!);

        // Move tiles from removed row back to pool
        if (tilesInRow.length > 0) {
          const tilesForPool = tilesInRow.map((tile) => ({
            ...tile,
            boardId: null,
            position: null,
          }));
          newPool = [...newPool, ...tilesForPool];
        }
      }
    }

    // Apply batch to board
    newBoard = applyRowChangesBatch(imprint.board, rowDiff);

    return {
      ...imprint,
      board: newBoard,
      pool: newPool,
    };
  }

  // Should never reach here
  console.error("[applyBatchDiffToImprint] Unknown operation type:", diff.meta.operationType);
  return imprint;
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

  // BFF fetcher for submitting operations to action
  const fetcher = useFetcher<typeof action>();

  // Queue context - consolidates all synchronous state tracking
  const queueContextRef = React.useRef<QueueContext>({
    latestVersion: loaderData.imprint.board.version,
    processingOpId: null,
    lastProcessedResponseId: null,
  });

  // Server state (source of truth)
  const [imprint, setImprint] = useState<Imprint>(loaderData.imprint);

  // Operation queue (FIFO)
  const [queue, setQueue] = useState<QueuedOperation[]>([]);

  // Processing flag computed from fetcher state (prevents concurrent processing)
  const isProcessing = fetcher.state !== "idle";

  // Conflict message for UI
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  // Sync with loader data when it changes (page navigation, etc)
  useEffect(() => {
    setImprint(loaderData.imprint);
  }, [loaderData.imprint]);

  // Compute optimistic state by applying all pending queue batch diffs
  // This runs on every render when queue changes
  const optimisticImprint = React.useMemo(() => {
    const pendingDiffs = queue
      .filter(
        (op) =>
          op.status === OperationStatus.PENDING ||
          op.status === OperationStatus.PROCESSING,
      )
      .map((op) => op.diff);

    let result = imprint;
    for (const diff of pendingDiffs) {
      result = applyBatchDiffToImprint(result, diff);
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
   * Queue processor - runs whenever queue changes
   * Picks up the first PENDING operation and processes it
   *
   * CRITICAL: Uses ref guard to prevent race conditions from React state batching
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: processOperation and fetcher.state are intentionally not in deps
  useEffect(() => {
    const pendingOps = queue.filter((op) => op.status === OperationStatus.PENDING);

    // CRITICAL: Check ref guard FIRST before any other checks
    // This prevents race condition when fetcher.submit() triggers re-render
    if (queueContextRef.current.processingOpId !== null) {
      devLog(
        "[Queue Processor] BLOCKED by ref guard:",
        queueContextRef.current.processingOpId,
      );
      return;
    }

    // Don't process if already processing or no pending ops
    if (isProcessing || pendingOps.length === 0) {
      return;
    }

    // Mark as processing IMMEDIATELY in ref (synchronous!)
    queueContextRef.current.processingOpId = pendingOps[0].id;
    devLog("[Queue Processor] Setting ref guard:", pendingOps[0].id);

    // Process first pending operation
    processOperation(pendingOps[0]);
  }, [queue, isProcessing]);

  /* ========================================================================
	   PROCESS OPERATION
	======================================================================== */

  /**
   * Process a single operation from the queue
   * Submits operation to BFF action via fetcher
   *
   * @param operation - Operation to process
   */
  const processOperation = (operation: QueuedOperation) => {
    // Mark operation as PROCESSING in queue
    setQueue((prev) =>
      prev.map((op) =>
        op.id === operation.id ? { ...op, status: OperationStatus.PROCESSING } : op,
      ),
    );

    // Build input for BFF action
    const input = {
      imprintId: boardId,
      version: queueContextRef.current.latestVersion, // ⚠️ CRITICAL: Use ref to avoid stale closure!
      diff: stripTypename(operation.diff) as AreaDiff | RowDiffBatch, // Strip __typename from entire diff
    };

    devLog("[useBoardQueue] processOperation:", {
      operationId: operation.id,
      diffType: operation.diff.meta.operationType,
      versionUsed: queueContextRef.current.latestVersion,
      queueLength: queue.length,
    });

    // Create FormData (action expects FormData)
    const formData = new FormData();
    formData.append("input", JSON.stringify(input));

    // Submit to BFF action via fetcher (fire-and-forget)
    fetcher.submit(formData, { method: "POST" });

    // NOTE: Response handling moved to separate useEffect watching fetcher.data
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
    queueContextRef.current.latestVersion = latestImprint.board.version;

    // Reset history
    historyManager.resetHistory(latestImprint.board, latestHistory);

    // Show conflict message
    setConflictMessage(
      "Board was modified by another user. Your pending changes have been reverted.",
    );

    // Notify parent
    onConflict?.(latestImprint.board, latestHistory);

    // Auto-dismiss after 5s
    setTimeout(() => setConflictMessage(null), 5000);
  };

  /* ========================================================================
	   RESPONSE HANDLERS
	======================================================================== */

  /**
   * Handle successful operation response
   * Updates server state with new version and removes operation from queue
   */
  const handleSuccessResponse = (
    response: NonNullable<typeof fetcher.data>,
    processingOp: QueuedOperation,
  ) => {
    devLog("[useBoardQueue] SUCCESS response:", {
      operationId: processingOp.id,
      oldVersion: queueContextRef.current.latestVersion,
      newVersion: response.latestImprint?.board.version,
      remainingQueue: queue.length - 1,
    });

    // Update server state with new version
    if (response.latestImprint) {
      setImprint(response.latestImprint);
      queueContextRef.current.latestVersion = response.latestImprint.board.version;
    }

    // Remove operation from queue
    setQueue((prev) => prev.filter((op) => op.id !== processingOp.id));

    // Clear processing ref (allow next operation)
    devLog("[Queue Processor] Clearing ref (SUCCESS)");
    queueContextRef.current.processingOpId = null;
  };

  /**
   * Handle conflict response (version mismatch)
   * Clears entire queue and resets to server state
   */
  const handleConflictResponse = (
    response: NonNullable<typeof fetcher.data>,
    processingOp: QueuedOperation,
  ) => {
    // biome-ignore lint/suspicious/noConsole: Error logging
    console.error("[useBoardQueue] CONFLICT detected:", {
      operationId: processingOp.id,
      clientVersion: queueContextRef.current.latestVersion,
      serverVersion: response.latestImprint?.board.version,
      queueLength: queue.length,
    });

    if (response.latestImprint) {
      handleConflict({
        latestImprint: response.latestImprint,
        latestHistory: response.latestHistory || [],
      });
    } else {
      setQueue([]);
    }

    // Clear processing ref on conflict
    devLog("[Queue Processor] Clearing ref (CONFLICT)");
    queueContextRef.current.processingOpId = null;
  };

  /**
   * Handle invalid response (network error or malformed data)
   * Clears queue and shows error message
   */
  const handleErrorResponse = () => {
    // biome-ignore lint/suspicious/noConsole: Error logging
    console.error("Invalid response from action");

    setQueue([]);
    setConflictMessage("Network error. Please try again.");
    setTimeout(() => setConflictMessage(null), 5000);

    // Clear processing ref on error
    devLog("[Queue Processor] Clearing ref (ERROR)");
    queueContextRef.current.processingOpId = null;
  };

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
      return;
    }

    const response = fetcher.data;
    const processingOp = queue.find((op) => op.status === OperationStatus.PROCESSING);

    // Generate unique identifier for deduplication
    const responseId = `${processingOp?.id || "none"}-${response?.ok}-${response?.latestImprint?.board.version}`;

    devLog("[Response Watcher] Fired:", {
      responseId,
      lastProcessedId: queueContextRef.current.lastProcessedResponseId,
    });

    // Check for duplicate response
    if (queueContextRef.current.lastProcessedResponseId === responseId) {
      // biome-ignore lint/suspicious/noConsole: Warning logging
      console.warn("[Response Watcher] DUPLICATE - already processed");
      return;
    }

    // Check for stale response
    if (!processingOp) {
      // biome-ignore lint/suspicious/noConsole: Warning logging
      console.warn("[Response Watcher] STALE DATA - no processing op");
      return;
    }

    // Mark response as processed
    queueContextRef.current.lastProcessedResponseId = responseId;

    // Route to appropriate handler
    if (typeof response.ok !== "boolean") {
      handleErrorResponse();
    } else if (response.ok) {
      handleSuccessResponse(response, processingOp);
    } else {
      handleConflictResponse(response, processingOp);
    }
  }, [fetcher.state, fetcher.data]);

  /* ========================================================================
	   ENQUEUE OPERATION
	======================================================================== */

  /**
   * Enqueue a batch operation and apply it optimistically
   * This is synchronous - user sees instant feedback
   * Optimistic state is computed automatically from queue in useMemo
   *
   * @param diff - Batch diff to enqueue (AreaDiff or RowDiffBatch)
   * @param source - Source of operation (USER, UNDO, or REDO)
   */
  const enqueueOperation = (
    diff: AreaDiff | RowDiffBatch,
    source: DiffSource = DiffSource.USER,
  ) => {
    // Add USER operations to history immediately (optimistic history)
    // This allows undo/redo to work even while operation is still processing
    if (source === DiffSource.USER) {
      historyManager.addDiffToHistory(diff);
    }

    const operation: QueuedOperation = {
      id: crypto.randomUUID(),
      diff,
      status: OperationStatus.PENDING,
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

    const cellPosition: CellPosition = {
      x: position.x,
      rowId: position.rowId,
    };

    const diff = createPlaceAreaDiff(tile, cellPosition, boardId, DiffSource.USER);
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

    const newAreaSize = dimensionsToSize(newSize.width, newSize.height);
    const diff = createResizeAreaDiff(placedTile, newAreaSize, DiffSource.USER);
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

    // Invert the diff based on its type
    let invertedDiff: AreaDiff | RowDiffBatch;
    if (diffToUndo.meta.operationType === "PLACE_TILE" ||
        diffToUndo.meta.operationType === "RESIZE_TILE" ||
        diffToUndo.meta.operationType === "REMOVE_TILE" ||
        diffToUndo.meta.operationType === "SWAP_TILE") {
      invertedDiff = invertAreaDiff(diffToUndo as AreaDiff);
    } else if (diffToUndo.meta.operationType === "INSERT_ROW" ||
               diffToUndo.meta.operationType === "REMOVE_ROW") {
      invertedDiff = invertRowDiffBatch(diffToUndo as RowDiffBatch);
    } else {
      console.error("Unknown diff type in undo");
      return;
    }

    // Update history immediately (shift past -> future)
    // This is reflected in UI immediately
    historyManager.undo();

    // Enqueue the inverted operation as UNDO to send to server
    // (won't be added to history again because source !== "USER")
    enqueueOperation(invertedDiff, DiffSource.UNDO);
  };

  /**
   * Insert a new row into the board
   *
   * @param afterRowId - ID of the row after which to insert (null = insert at beginning)
   */
  const insertRow = (afterRowId: string | null) => {
    // Generate new row ID
    const newRowId = crypto.randomUUID();

    // Determine order for new row (always use integer order)
    let newOrder: number;
    if (afterRowId === null) {
      // Insert at beginning (order = 0, backend will shift other rows)
      newOrder = 0;
    } else {
      // Find the row to insert after
      const afterRow = optimisticImprint.board.rows.find((r) => r.id === afterRowId);
      if (!afterRow) {
        console.warn(`Cannot insert row: row ${afterRowId} not found`);
        return;
      }

      // Insert after this row with order = afterRow.order + 1
      // Backend will shift all rows with order >= newOrder by +1
      newOrder = afterRow.order + 1;
    }

    // Create INSERT_ROW batch diff
    const diff = createInsertRowDiff(newRowId, newOrder, DiffSource.USER);
    enqueueOperation(diff);
  };

  /**
   * Remove a row from the board
   * Tiles on the row will be moved to pool by the server
   *
   * @param rowId - ID of the row to remove
   */
  const removeRow = (rowId: string) => {
    // Find the row to remove
    const row = optimisticImprint.board.rows.find((r) => r.id === rowId);
    if (!row) {
      console.warn(`Cannot remove row: row ${rowId} not found`);
      return;
    }

    // Create REMOVE_ROW batch diff
    const diff = createRemoveRowDiff(rowId, row.order, DiffSource.USER);
    enqueueOperation(diff);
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
    enqueueOperation(nextDiff, DiffSource.REDO);
  };

  /* ========================================================================
	   RETURN
	======================================================================== */

  // Calculate queue length (pending + processing operations)
  const queueLength = queue.filter(
    (op) =>
      op.status === OperationStatus.PENDING ||
      op.status === OperationStatus.PROCESSING,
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

    // Tile operations
    placeTile,
    resizeTile,

    // Row operations
    insertRow,
    removeRow,

    // History (undo/redo go through queue naturally)
    undo,
    redo,
    // Undo/redo are always enabled based on history state (per architecture requirements)
    canUndo: historyManager.canUndo,
    canRedo: historyManager.canRedo,
  };
}
