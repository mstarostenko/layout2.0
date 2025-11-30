/**
 * Main board hook using React 19's useOptimistic for optimistic UI updates
 * Uses direct GraphQL calls instead of React Router actions
 */

import { useOptimistic, useState, useEffect, useTransition } from "react";
import { useLoaderData } from "react-router";
import type { Board, Tile, Position, Dimensions, Imprint } from "~/types/board";
import type { TileDiff } from "~/types/diff";
import type { loader } from "~/routes/board.$boardId";
import { useHistory } from "./useHistory";
import {
  createPlaceTileDiff,
  createResizeTileDiff,
  applyDiff,
  stripTypename,
} from "~/utils/diff";
import { graphqlRequest } from "~/server/graphql";
import { APPLY_DIFF_MUTATION } from "~/graphql/queries";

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
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  // useTransition for wrapping optimistic updates (required for non-form actions)
  const [isPending, startTransition] = useTransition();

  // Get data from loader (server-side fetched)
  const loaderData = useLoaderData<typeof loader>();

  // Client-managed server state - UNIFIED imprint (board + pool together)
  const [imprint, setImprint] = useState<Imprint>(loaderData.imprint);

  // Sync with loader data when it changes (page navigation, etc)
  useEffect(() => {
    setImprint(loaderData.imprint);
  }, [loaderData.imprint]);

  // History management with undo/redo
  const historyManager = useHistory({
    initialBoard: imprint.board,
    tiles: imprint.pool,
  });

  // React 19's useOptimistic for immediate UI updates of BOTH board and pool
  const [optimisticImprint, setOptimisticImprint] = useOptimistic(
    imprint,
    (currentImprint: Imprint, diff: TileDiff) => {
      try {
        // Apply diff to board
        const newBoard = applyDiff(currentImprint.board, diff, currentImprint.pool);

        // Update pool based on operation type
        let newPool = currentImprint.pool;

        if (diff.operationType === "PLACE_TILE" && diff.after?.boardId) {
          // Remove tile from pool when placing
          newPool = currentImprint.pool.filter(t => t.id !== diff.tileId);
        } else if (diff.operationType === "REMOVE_TILE" && diff.before?.boardId) {
          // Add tile back to pool when removing
          const tile = currentImprint.board.cells.find(c => c.tile?.id === diff.tileId)?.tile;
          if (tile) {
            // Return tile to pool with null board assignment
            newPool = [...currentImprint.pool, { ...tile, boardId: null, position: null }];
          }
        }
        // RESIZE_TILE and SWAP_TILES don't affect pool

        return {
          ...currentImprint,
          board: newBoard,
          pool: newPool,
        };
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to apply optimistic diff:", error);
        return currentImprint;
      }
    },
  );

  /**
   * Execute a diff operation with optimistic update
   * Handles success and conflict scenarios using direct GraphQL calls
   */
  const executeDiff = async (diff: TileDiff) => {
    // Apply optimistic update immediately (updates both board and pool)
    // Wrapped in startTransition since this is NOT called from <form action>
    startTransition(() => {
      setOptimisticImprint(diff);
    });

    try {
      // Artificial delay for testing (keep for demo purposes)
      const ARTIFICIAL_DELAY_MS = 2000;
      if (ARTIFICIAL_DELAY_MS > 0) {
        // biome-ignore lint/suspicious/noConsole: Demo logging
        console.log(`⏱️  Simulating ${ARTIFICIAL_DELAY_MS}ms network delay...`);
        await new Promise((resolve) => setTimeout(resolve, ARTIFICIAL_DELAY_MS));
      }

      // Call server via GraphQL
      const response = await graphqlRequest<{ applyDiff: any }>(
        APPLY_DIFF_MUTATION,
        {
          input: {
            imprintId: boardId,
            version: imprint.board.version,  // Use current imprint version
            diff: {
              tileId: diff.tileId,
              before: stripTypename(diff.before),
              after: stripTypename(diff.after),
              operationType: diff.operationType,
            },
          },
        }
      );

      // On SUCCESS: Trust optimistic update, only update history
      if (response.applyDiff.ok) {
        // DON'T update imprint state - trust optimistic update!
        // Only sync history with server version
        historyManager.syncBoard(response.applyDiff.latestImprint.board);
        historyManager.addDiffToHistory(diff);
      }
    } catch (error: any) {
      // On ERROR/CONFLICT: Reset entire imprint from server
      if (error.response?.errors?.[0]?.extensions?.latestImprint) {
        const latestImprint = error.response.errors[0].extensions.latestImprint;
        const latestHistory = error.response.errors[0].extensions.latestHistory || [];

        setConflictMessage(
          "Board was modified by another user. Your changes have been reverted."
        );

        // Reset ENTIRE imprint (board + pool) from server
        setImprint(latestImprint);
        historyManager.resetHistory(latestImprint.board, latestHistory);

        onConflict?.(latestImprint.board, latestHistory);

        // Auto-dismiss conflict message
        setTimeout(() => setConflictMessage(null), 5000);
      } else {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to apply diff:", error);
      }
    }
  };

  /**
   * Place a tile from TileExplorer onto the board
   * Pool update is handled automatically by useOptimistic reducer
   */
  const placeTile = async (tileId: string, position: Position) => {
    const tile = imprint.pool.find((t) => t.id === tileId);
    if (!tile) {
      // biome-ignore lint/suspicious/noConsole: Development debugging
      console.error(`Tile ${tileId} not found in pool`);
      return;
    }

    const diff = createPlaceTileDiff(tile, position, boardId);
    await executeDiff(diff);
  };

  /**
   * Resize a tile at its current position
   */
  const resizeTile = async (tileId: string, newSize: Dimensions) => {
    // Find the tile from board cells (tiles are now embedded in cells)
    const placedTile = historyManager.board.cells.find(
      (cell) => cell.tile?.id === tileId,
    )?.tile;

    if (!placedTile) {
      // biome-ignore lint/suspicious/noConsole: Development debugging
      console.error(`Tile ${tileId} not found on board`);
      return;
    }

    const diff = createResizeTileDiff(placedTile, newSize);
    await executeDiff(diff);
  };

  /**
   * Undo the last operation
   * Updates local history first, then syncs with server
   * Pool update is handled automatically by useOptimistic reducer
   */
  const undo = async () => {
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

    // Apply inverted diff optimistically (updates both board and pool)
    // Wrapped in startTransition since this is NOT called from <form action>
    startTransition(() => {
      setOptimisticImprint(invertedDiff);
    });

    try {
      // Artificial delay for testing
      const ARTIFICIAL_DELAY_MS = 2000;
      if (ARTIFICIAL_DELAY_MS > 0) {
        // biome-ignore lint/suspicious/noConsole: Demo logging
        console.log(`⏱️  Simulating ${ARTIFICIAL_DELAY_MS}ms network delay for undo...`);
        await new Promise((resolve) => setTimeout(resolve, ARTIFICIAL_DELAY_MS));
      }

      const response = await graphqlRequest<{ applyDiff: any }>(
        APPLY_DIFF_MUTATION,
        {
          input: {
            imprintId: boardId,
            version: imprint.board.version,  // Use imprint version
            diff: {
              tileId: invertedDiff.tileId,
              before: stripTypename(invertedDiff.before),
              after: stripTypename(invertedDiff.after),
              operationType: invertedDiff.operationType,
            },
          },
        }
      );

      if (response.applyDiff.ok) {
        // Trust optimistic update, only sync history
        historyManager.syncBoard(response.applyDiff.latestImprint.board);
      }
    } catch (error: any) {
      // Handle conflict: reset entire imprint
      if (error.response?.errors?.[0]?.extensions?.latestImprint) {
        const latestImprint = error.response.errors[0].extensions.latestImprint;
        const latestHistory = error.response.errors[0].extensions.latestHistory || [];

        setConflictMessage(
          "Board was modified by another user. Your changes have been reverted."
        );

        setImprint(latestImprint);  // Reset both board and pool
        historyManager.resetHistory(latestImprint.board, latestHistory);
        onConflict?.(latestImprint.board, latestHistory);

        setTimeout(() => setConflictMessage(null), 5000);
      } else {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to undo:", error);
      }
    }
  };

  /**
   * Redo the last undone operation
   * Updates local history first, then syncs with server
   * Pool update is handled automatically by useOptimistic reducer
   */
  const redo = async () => {
    if (historyManager.history.future.length === 0) {
      // biome-ignore lint/suspicious/noConsole: Development debugging
      console.warn("Cannot redo: no operations to redo");
      return;
    }

    // Get the next diff from future stack
    const nextDiff = historyManager.history.future[0];

    // Update local history first (optimistic)
    historyManager.redo();

    // Apply diff optimistically (updates both board and pool)
    // Wrapped in startTransition since this is NOT called from <form action>
    startTransition(() => {
      setOptimisticImprint(nextDiff);
    });

    try {
      // Artificial delay for testing
      const ARTIFICIAL_DELAY_MS = 2000;
      if (ARTIFICIAL_DELAY_MS > 0) {
        // biome-ignore lint/suspicious/noConsole: Demo logging
        console.log(`⏱️  Simulating ${ARTIFICIAL_DELAY_MS}ms network delay for redo...`);
        await new Promise((resolve) => setTimeout(resolve, ARTIFICIAL_DELAY_MS));
      }

      const response = await graphqlRequest<{ applyDiff: any }>(
        APPLY_DIFF_MUTATION,
        {
          input: {
            imprintId: boardId,
            version: imprint.board.version,  // Use imprint version
            diff: {
              tileId: nextDiff.tileId,
              before: stripTypename(nextDiff.before),
              after: stripTypename(nextDiff.after),
              operationType: nextDiff.operationType,
            },
          },
        }
      );

      if (response.applyDiff.ok) {
        // Trust optimistic update, only sync history
        historyManager.syncBoard(response.applyDiff.latestImprint.board);
      }
    } catch (error: any) {
      // Handle conflict: reset entire imprint
      if (error.response?.errors?.[0]?.extensions?.latestImprint) {
        const latestImprint = error.response.errors[0].extensions.latestImprint;
        const latestHistory = error.response.errors[0].extensions.latestHistory || [];

        setConflictMessage(
          "Board was modified by another user. Your changes have been reverted."
        );

        setImprint(latestImprint);  // Reset both board and pool
        historyManager.resetHistory(latestImprint.board, latestHistory);
        onConflict?.(latestImprint.board, latestHistory);

        setTimeout(() => setConflictMessage(null), 5000);
      } else {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to redo:", error);
      }
    }
  };

  return {
    // State - return optimistic versions
    board: optimisticImprint.board,
    pool: optimisticImprint.pool,

    // Expose server imprint for debugging
    serverBoard: imprint.board,
    serverPool: imprint.pool,

    loading: false, // Loader handles loading state
    error: null, // Error boundary handles errors
    isPending, // From useTransition (true while optimistic updates are applying)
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
