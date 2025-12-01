/**
 * TypeScript types for TodoList domain
 * Mirrors the client-side types
 */

export interface TodoItem {
  id: string;
  listId: string;
  text: string;
  completed: boolean;
  order: number;
  createdAt: string;
}

export interface TodoList {
  id: string;
  version: number;
  items: TodoItem[];
  updatedAt: string;
  updatedBy: string;
}

export interface TodoDiff {
  itemId: string;
  before: Partial<TodoItem> | null;
  after: Partial<TodoItem> | null;
  operationType: 'ADD_ITEM' | 'TOGGLE_COMPLETE' | 'EDIT_TEXT' | 'DELETE_ITEM';
}

export interface ApplyTodoDiffResponse {
  ok: boolean;
  latestVersion?: number;
  latestList?: TodoList;
  latestHistory?: TodoDiff[];
}
