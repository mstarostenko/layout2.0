/**
 * Main board hook using React 19's useOptimistic for optimistic UI updates
 * Uses React Router loaders/actions for data fetching and mutations
 */

import {
  useOptimistic,
  useCallback,
  useState,
  useTransition,
  useEffect,
} from "react";
import { useFetcher, useLoaderData } from "react-router";
import type { Board, Tile, Position, Dimensions } from "~/types/board";
import type { TileDiff } from "~/types/diff";
import type { loader, action } from "~/routes/board.$boardId";
import { useHistory } from "./useHistory";
import {
  createPlaceTileDiff,
  createResizeTileDiff,
  applyDiff,
  stripTypename,
} from "~/utils/diff";

interface UseBoardDiffOptions {
  boardId: string;
  onConflict?: (serverBoard: Board, serverHistory: TileDiff[]) => void;
}

/**
 * Hook for managing board state with diff-based optimistic updates
 *
 * Features:
 * - React 19's useOptimistic for immediate UI updates
 * - Diff-based history for undo/redo
 * - Simple conflict resolution (accept server state)
 * - No subscriptions (HTTP-only)
 *
 * @param options.boardId - ID of the board to manage
 * @param options.onConflict - Callback when server rejects optimistic update
 * @returns Board state and operations
 */
export function useBoardDiff({ boardId, onConflict }: UseBoardDiffOptions) {
  const [isPending, startTransition] = useTransition();
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [lastDiff, setLastDiff] = useState<TileDiff | null>(null);

  // Get data from loader (server-side fetched)
  const loaderData = useLoaderData<typeof loader>();
  const imprint = loaderData.imprint;

  // React Router fetcher for mutations
  const fetcher = useFetcher<typeof action>();

  // Create a default empty board for initial load
  const defaultBoard: Board = {
    id: boardId,
    version: 0,
    width: 4,
    height: 3,
    cells: [],
    updatedAt: new Date().toISOString(),
    updatedBy: "system",
  };

  // History management with undo/redo
  const historyManager = useHistory({
    initialBoard: imprint?.board || defaultBoard,
    tiles: imprint?.pool || [],
  });

  // React 19's useOptimistic for immediate UI updates
  const [optimisticBoard, addOptimisticUpdate] = useOptimistic(
    historyManager.board,
    (currentBoard: Board, diff: TileDiff) => {
      try {
        return applyDiff(currentBoard, diff, imprint?.pool || []);
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to apply optimistic diff:", error);
        return currentBoard;
      }
    },
  );

  /**
   * Execute a diff operation with optimistic update
   * Handles success and conflict scenarios
   */
  const executeDiff = useCallback(
    async (diff: TileDiff) => {
      // Track this diff for later (when response arrives)
      setLastDiff(diff);

      // Apply optimistic update immediately
      startTransition(() => {
        addOptimisticUpdate(diff);
      });

      // Prepare FormData for action
      const formData = new FormData();
      formData.set("intent", "applyDiff");
      formData.set(
        "input",
        JSON.stringify({
          imprintId: boardId,
          version: historyManager.board.version,
          diff: {
            tileId: diff.tileId,
            before: stripTypename(diff.before),
            after: stripTypename(diff.after),
            operationType: diff.operationType,
          },
        }),
      );

      // Submit to React Router action
      fetcher.submit(formData, { method: "POST" });
    },
    [boardId, historyManager, fetcher, addOptimisticUpdate],
  );

  // Handle fetcher response when it arrives
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data && lastDiff) {
      const result = fetcher.data;

      if (result.ok) {
        // Success: Sync board with server state (which already has diff applied)
        historyManager.syncBoard(result.latestImprint.board);
        // Add diff to history WITHOUT re-applying it to the board
        historyManager.addDiffToHistory(lastDiff);
        setLastDiff(null);
      } else {
        // Conflict: Accept server's Imprint (board + pool)
        const message =
          "Board was modified by another user. Your changes have been reverted.";
        setConflictMessage(message);

        if (result.latestImprint) {
          historyManager.resetHistory(
            result.latestImprint.board,
            result.latestHistory || [],
          );
          onConflict?.(result.latestImprint.board, result.latestHistory || []);
        }

        // Auto-dismiss conflict message after 5 seconds
        setTimeout(() => setConflictMessage(null), 5000);
        setLastDiff(null);
      }
    }
  }, [fetcher.state, fetcher.data, lastDiff, historyManager, onConflict]);

  /**
   * Place a tile from TileExplorer onto the board
   */
  const placeTile = useCallback(
    async (tileId: string, position: Position) => {
      const tile = imprint?.pool.find((t) => t.id === tileId);
      if (!tile) {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error(`Tile ${tileId} not found in pool`);
        return;
      }

      const diff = createPlaceTileDiff(tile, position, boardId);
      await executeDiff(diff);
    },
    [boardId, imprint, executeDiff],
  );

  /**
   * Resize a tile at its current position
   */
  const resizeTile = useCallback(
    async (tileId: string, newSize: Dimensions) => {
      // Find the tile from board cells (tiles are now embedded in cells)
      const placedTile = historyManager.board.cells.find(
        (cell) => cell.tile?.id === tileId,
      )?.tile;

      if (!placedTile) {
        console.error(`Tile ${tileId} not found on board`);
        return;
      }

      const diff = createResizeTileDiff(placedTile, newSize);
      await executeDiff(diff);
    },
    [historyManager.board, executeDiff],
  );

  /**
   * Undo the last operation
   * Updates local history first, then syncs with server
   */
  const undo = useCallback(async () => {
    if (historyManager.history.past.length === 0) {
      // biome-ignore lint/suspicious/noConsole: Development debugging
      console.warn("Cannot undo: no operations in history");
      return;
    }

    // Get the last diff from history
    const lastDiffToUndo =
      historyManager.history.past[historyManager.history.past.length - 1];

    // Create inverted diff (swap before/after)
    const invertedDiff: TileDiff = {
      ...lastDiffToUndo,
      before: lastDiffToUndo.after,
      after: lastDiffToUndo.before,
    };

    // Update local history first (optimistic)
    historyManager.undo();

    // Prepare FormData for action
    const formData = new FormData();
    formData.set("intent", "undo");
    formData.set(
      "input",
      JSON.stringify({
        imprintId: boardId,
        version: historyManager.board.version,
        diff: {
          tileId: invertedDiff.tileId,
          before: stripTypename(invertedDiff.before),
          after: stripTypename(invertedDiff.after),
          operationType: invertedDiff.operationType,
        },
      }),
    );

    // Submit to React Router action
    fetcher.submit(formData, { method: "POST" });
  }, [boardId, historyManager, fetcher]);

  /**
   * Redo the last undone operation
   * Updates local history first, then syncs with server
   */
  const redo = useCallback(async () => {
    if (historyManager.history.future.length === 0) {
      // biome-ignore lint/suspicious/noConsole: Development debugging
      console.warn("Cannot redo: no operations to redo");
      return;
    }

    // Get the next diff from future stack
    const nextDiff = historyManager.history.future[0];

    // Update local history first (optimistic)
    historyManager.redo();

    // Prepare FormData for action
    const formData = new FormData();
    formData.set("intent", "redo");
    formData.set(
      "input",
      JSON.stringify({
        imprintId: boardId,
        version: historyManager.board.version,
        diff: {
          tileId: nextDiff.tileId,
          before: stripTypename(nextDiff.before),
          after: stripTypename(nextDiff.after),
          operationType: nextDiff.operationType,
        },
      }),
    );

    // Submit to React Router action
    fetcher.submit(formData, { method: "POST" });
  }, [boardId, historyManager, fetcher]);

  return {
    // State
    board: optimisticBoard,
    serverBoard: historyManager.board,
    pool: imprint?.pool || [],
    loading: false, // Loader handles loading state
    error: null, // Error boundary handles errors
    isPending: isPending || fetcher.state !== "idle",
    conflictMessage,

    // Operations
    placeTile,
    resizeTile,

    // Undo/Redo
    undo,
    redo,
    canUndo: historyManager.canUndo,
    canRedo: historyManager.canRedo,
  };
}
