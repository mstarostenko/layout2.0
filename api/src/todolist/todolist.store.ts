/**
 * In-memory data store for TodoLists
 * Mirrors the architecture of BoardStore
 */

import { Injectable } from '@nestjs/common';
import { TodoList, TodoItem, TodoDiff, ApplyTodoDiffResponse } from './todolist.types';

interface TodoListWithHistory {
  list: TodoList;
  history: TodoDiff[];
}

interface DataStore {
  lists: Map<string, TodoListWithHistory>;
}

@Injectable()
export class TodoListStore {
  private store: DataStore = {
    lists: new Map(),
  };

  private isInitialized = false;

  /**
   * Initialize store with demo data
   */
  initializeStore() {
    if (this.isInitialized) {
      console.log('⚡ TodoList store already initialized (skipping)');
      return;
    }

    const demoList = this.createDemoList('demo-list');
    this.store.lists.set('demo-list', { list: demoList, history: [] });

    this.isInitialized = true;
    console.log('✅ TodoList store initialized with demo data');
  }

  /**
   * Create demo list with sample items
   */
  private createDemoList(listId: string): TodoList {
    const now = new Date().toISOString();

    const items: TodoItem[] = [
      {
        id: 'item-1',
        listId,
        text: 'Learn React 19 useOptimistic',
        completed: true,
        order: 1,
        createdAt: now,
      },
      {
        id: 'item-2',
        listId,
        text: 'Understand version-based OCC',
        completed: true,
        order: 2,
        createdAt: now,
      },
      {
        id: 'item-3',
        listId,
        text: 'Implement queue-based optimistic UI',
        completed: false,
        order: 3,
        createdAt: now,
      },
      {
        id: 'item-4',
        listId,
        text: 'Test conflict resolution',
        completed: false,
        order: 4,
        createdAt: now,
      },
      {
        id: 'item-5',
        listId,
        text: 'Add undo/redo support',
        completed: false,
        order: 5,
        createdAt: now,
      },
    ];

    return {
      id: listId,
      version: 1,
      items,
      updatedAt: now,
      updatedBy: 'system',
    };
  }

  /**
   * Get a TodoList by ID
   */
  getList(id: string): TodoList | undefined {
    const listWithHistory = this.store.lists.get(id);
    return listWithHistory?.list;
  }

  /**
   * Get history for a list
   */
  getHistory(id: string): TodoDiff[] {
    const listWithHistory = this.store.lists.get(id);
    return listWithHistory?.history || [];
  }

  /**
   * Apply a diff to the list with version checking and history tracking
   */
  async applyDiff(
    listId: string,
    expectedVersion: number,
    diff: TodoDiff,
  ): Promise<ApplyTodoDiffResponse> {
    const current = this.store.lists.get(listId);
    if (!current) {
      throw new Error(`TodoList ${listId} not found`);
    }

    console.log(
      `[applyDiff] List ${listId} - Current version: ${current.list.version}, Expected: ${expectedVersion}`,
    );

    // Version conflict check
    if (current.list.version !== expectedVersion) {
      return {
        ok: false,
        latestVersion: current.list.version,
        latestList: current.list,
        latestHistory: current.history,
      };
    }

    // Apply the diff
    const newList = this.applyDiffToList(current.list, diff);

    let newHistory = [...current.history, diff];

    // Enforce 50-operation limit
    if (newHistory.length > 50) {
      newHistory = newHistory.slice(newHistory.length - 50);
    }

    // Save updated list with new history
    this.store.lists.set(listId, { list: newList, history: newHistory });

    return {
      ok: true,
      latestVersion: newList.version,
      latestList: newList,
      latestHistory: newHistory,
    };
  }

  /**
   * Apply a diff to list state
   */
  private applyDiffToList(list: TodoList, diff: TodoDiff): TodoList {
    const newList = {
      ...list,
      version: list.version + 1,
      updatedAt: new Date().toISOString(),
    };

    console.log(
      `[applyDiffToList] ${diff.operationType} on item ${diff.itemId}: v${list.version} -> v${newList.version}`,
    );

    // Handle delete operation
    if (diff.after === null) {
      return {
        ...newList,
        items: newList.items.filter((item) => item.id !== diff.itemId),
      };
    }

    // Handle insert operation
    if (diff.before === null) {
      const newItem: TodoItem = {
        id: diff.itemId,
        listId: list.id,
        ...(diff.after as any),
      };
      return {
        ...newList,
        items: [...newList.items, newItem],
      };
    }

    // Handle update operation
    return {
      ...newList,
      items: newList.items.map((item) =>
        item.id === diff.itemId ? { ...item, ...(diff.after as any) } : item,
      ),
    };
  }

  /**
   * Clear all storage
   */
  clearStorage(): void {
    this.store.lists.clear();
    this.isInitialized = false;
  }

  /**
   * Reset a list to demo data
   */
  resetList(listId: string): TodoList {
    const demoList = this.createDemoList(listId);
    this.store.lists.set(listId, { list: demoList, history: [] });
    return demoList;
  }
}
