/**
 * Diff engine for applying and creating todo diffs
 * Core logic for the diff-based TodoList state management
 *
 * Mirrors the structure of app/utils/diff.ts but for TodoList domain
 */

import type { TodoDiff, TodoItem, TodoList } from "~/types/todo"

/**
 * Apply a diff to a TodoList state
 * Returns new TodoList with diff applied
 *
 * Handles three operation types:
 * - Insert: before=null, after=present (add new item)
 * - Delete: before=present, after=null (remove item)
 * - Update: before=present, after=present (toggle/edit item)
 *
 * @param list - Current list state
 * @param diff - Diff to apply
 * @returns New list state with diff applied
 */
export function applyTodoDiff(list: TodoList, diff: TodoDiff): TodoList {
	// Handle delete operation
	if (diff.after === null) {
		return {
			...list,
			items: list.items.filter((item) => item.id !== diff.itemId),
		}
	}

	// Handle insert operation
	if (diff.before === null) {
		const newItem: TodoItem = {
			id: diff.itemId,
			...(diff.after as Partial<TodoItem>),
		} as TodoItem

		return {
			...list,
			items: [...list.items, newItem],
		}
	}

	// Handle update operation (toggle complete, edit text)
	const updatedItems = list.items.map((item) => {
		if (item.id === diff.itemId) {
			return {
				...item,
				...(diff.after as Partial<TodoItem>),
			}
		}
		return item
	})

	return {
		...list,
		items: updatedItems,
	}
}

/**
 * Invert a diff for undo operation
 * Swaps before and after states
 *
 * @param diff - Original diff to invert
 * @returns Inverted diff
 */
export function invertTodoDiff(diff: TodoDiff): TodoDiff {
	return {
		...diff,
		before: diff.after,
		after: diff.before,
	}
}

/**
 * Create a diff for adding a new item to the list
 *
 * @param text - Text for the new item
 * @param listId - ID of the list
 * @returns Diff representing the add operation
 */
export function createAddItemDiff(text: string, listId: string): TodoDiff {
	const itemId = crypto.randomUUID()
	const now = new Date().toISOString()

	return {
		itemId,
		before: null,
		after: {
			id: itemId,
			listId,
			text,
			completed: false,
			order: Date.now(), // Use timestamp for ordering
			createdAt: now,
		},
		operationType: "ADD_ITEM",
	}
}

/**
 * Create a diff for toggling an item's completed status
 *
 * @param item - Current item to toggle
 * @returns Diff representing the toggle operation
 */
export function createToggleCompleteDiff(item: TodoItem): TodoDiff {
	return {
		itemId: item.id,
		before: {
			completed: item.completed,
		},
		after: {
			completed: !item.completed,
		},
		operationType: "TOGGLE_COMPLETE",
	}
}

/**
 * Create a diff for editing an item's text
 *
 * @param item - Current item to edit
 * @param newText - New text value
 * @returns Diff representing the edit operation
 */
export function createEditTextDiff(item: TodoItem, newText: string): TodoDiff {
	return {
		itemId: item.id,
		before: {
			text: item.text,
		},
		after: {
			text: newText,
		},
		operationType: "EDIT_TEXT",
	}
}

/**
 * Create a diff for deleting an item from the list
 *
 * @param item - Item to delete
 * @returns Diff representing the delete operation
 */
export function createDeleteItemDiff(item: TodoItem): TodoDiff {
	return {
		itemId: item.id,
		before: {
			id: item.id,
			listId: item.listId,
			text: item.text,
			completed: item.completed,
			order: item.order,
			createdAt: item.createdAt,
		},
		after: null,
		operationType: "DELETE_ITEM",
	}
}
