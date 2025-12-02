/**
 * useTodoHandler - React 19 useOptimistic with Event Handlers
 *
 * Approach 3: Event handlers + startTransition + useOptimistic
 * - React 19's useOptimistic for immediate UI updates
 * - Manual startTransition wrapper for event handlers
 * - No form boilerplate, no queue complexity
 * - Direct event handlers for operations
 *
 * Best for: Event-driven UIs, drag-and-drop, button clicks
 */

import { useOptimistic, useState, useTransition } from "react";
import type { TodoDiff, TodoList } from "~/types/todo";
import { useTodoHistory } from "./useTodoHistory";
import {
  applyTodoDiff,
  createAddItemDiff,
  createDeleteItemDiff,
  createEditTextDiff,
  createToggleCompleteDiff,
} from "~/utils/todo-diff";
import { applyTodoDiffMutation } from "~/todolist-api/api";

interface UseTodoHandlerOptions {
  listId: string;
  initialList: TodoList;
  onConflict?: (serverList: TodoList, serverHistory: TodoDiff[]) => void;
}

/**
 * Hook for managing TodoList with useOptimistic + event handlers
 *
 * Key differences from Queue approach:
 * - Uses useOptimistic instead of useMemo
 * - Direct event handlers instead of queue
 * - startTransition wrapper for non-form actions
 * - Simpler, less code, but requires manual startTransition
 */
export function useTodoHandler({
  listId,
  initialList,
  onConflict,
}: UseTodoHandlerOptions) {
  const [list, setList] = useState<TodoList>(initialList);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  // useTransition for wrapping optimistic updates
  const [isPending, startTransition] = useTransition();

  // History management
  const historyManager = useTodoHistory({ initialList: list });

  // React 19's useOptimistic for immediate UI updates
  const [optimisticList, setOptimisticList] = useOptimistic(
    list,
    (currentList: TodoList, diff: TodoDiff) => {
      try {
        return applyTodoDiff(currentList, diff);
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to apply optimistic diff:", error);
        return currentList;
      }
    },
  );

  /**
   * Execute a diff operation with optimistic update
   */
  const executeDiff = async (
    diff: TodoDiff,
    source: "USER" | "UNDO" | "REDO" = "USER",
  ) => {
    // Apply optimistic update immediately (OUTSIDE startTransition)
    setOptimisticList(diff);

    // Add to history immediately for USER operations
    if (source === "USER") {
      historyManager.addDiffToHistory(diff);
    }

    // Wrap only the async server call in startTransition
    startTransition(async () => {
      try {
        const response = await applyTodoDiffMutation({
          listId,
          version: list.version,
          diff,
        });

        if (response.ok && response.latestList) {
          // Trust optimistic update, only sync server state
          setList(response.latestList);
          historyManager.syncList(response.latestList);
        } else if (!response.ok && response.latestList) {
          // Conflict: reset to server state
          setConflictMessage(
            "List was modified by another user. Your changes have been reverted.",
          );

          setList(response.latestList);
          historyManager.resetHistory(
            response.latestList,
            response.latestHistory || [],
          );

          onConflict?.(response.latestList, response.latestHistory || []);

          setTimeout(() => setConflictMessage(null), 5000);
        }
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to apply diff:", error);
      }
    });
  };

  /**
   * Add a new item to the list
   */
  const addItem = async (text: string) => {
    const diff = createAddItemDiff(text, listId);
    await executeDiff(diff);
  };

  /**
   * Toggle an item's completed status
   */
  const toggleComplete = async (itemId: string) => {
    const item = optimisticList.items.find((i) => i.id === itemId);
    if (!item) return;

    const diff = createToggleCompleteDiff(item);
    await executeDiff(diff);
  };

  /**
   * Edit an item's text
   */
  const editText = async (itemId: string, newText: string) => {
    const item = optimisticList.items.find((i) => i.id === itemId);
    if (!item) return;

    const diff = createEditTextDiff(item, newText);
    await executeDiff(diff);
  };

  /**
   * Delete an item from the list
   */
  const deleteItem = async (itemId: string) => {
    const item = optimisticList.items.find((i) => i.id === itemId);
    if (!item) return;

    const diff = createDeleteItemDiff(item);
    await executeDiff(diff);
  };

  /**
   * Undo the last operation
   */
  const undo = async () => {
    if (historyManager.history.past.length === 0) return;

    const diffToUndo =
      historyManager.history.past[historyManager.history.past.length - 1];

    // Invert the diff
    const invertedDiff: TodoDiff = {
      ...diffToUndo,
      before: diffToUndo.after,
      after: diffToUndo.before,
    };

    // Update local history first
    historyManager.undo();

    // Apply optimistic update immediately (OUTSIDE startTransition)
    setOptimisticList(invertedDiff);

    // Wrap only the async server call in startTransition
    startTransition(async () => {
      try {
        const response = await applyTodoDiffMutation({
          listId,
          version: list.version,
          diff: invertedDiff,
        });

        if (response.ok && response.latestList) {
          setList(response.latestList);
          historyManager.syncList(response.latestList);
        } else if (!response.ok && response.latestList) {
          // Conflict
          setConflictMessage(
            "List was modified by another user. Your changes have been reverted.",
          );
          setList(response.latestList);
          historyManager.resetHistory(
            response.latestList,
            response.latestHistory || [],
          );
          onConflict?.(response.latestList, response.latestHistory || []);
          setTimeout(() => setConflictMessage(null), 5000);
        }
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to undo:", error);
      }
    });
  };

  /**
   * Redo the last undone operation
   */
  const redo = async () => {
    if (historyManager.history.future.length === 0) return;

    const nextDiff = historyManager.history.future[0];

    // Update local history first
    historyManager.redo();

    // Apply optimistic update immediately (OUTSIDE startTransition)
    setOptimisticList(nextDiff);

    // Wrap only the async server call in startTransition
    startTransition(async () => {
      try {
        const response = await applyTodoDiffMutation({
          listId,
          version: list.version,
          diff: nextDiff,
        });

        if (response.ok && response.latestList) {
          setList(response.latestList);
          historyManager.syncList(response.latestList);
        } else if (!response.ok && response.latestList) {
          // Conflict
          setConflictMessage(
            "List was modified by another user. Your changes have been reverted.",
          );
          setList(response.latestList);
          historyManager.resetHistory(
            response.latestList,
            response.latestHistory || [],
          );
          onConflict?.(response.latestList, response.latestHistory || []);
          setTimeout(() => setConflictMessage(null), 5000);
        }
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: Development debugging
        console.error("Failed to redo:", error);
      }
    });
  };

  return {
    list: optimisticList,
    serverList: list,
    isPending,
    conflictMessage,

    addItem,
    toggleComplete,
    editText,
    deleteItem,

    undo,
    redo,
    canUndo: historyManager.canUndo,
    canRedo: historyManager.canRedo,

    hasPendingOperations: isPending,
  };
}
