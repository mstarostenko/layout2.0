/**
 * In-Memory Storage for TodoList API
 *
 * Stores TodoList instances and their history in memory.
 * In a real application, this would be replaced with a database.
 */

import type { TodoDiff, TodoItem, TodoList } from "~/types/todo"

interface StoredData {
	list: TodoList
	history: TodoDiff[]
}

// In-memory storage: Map<listId, StoredData>
const storage = new Map<string, StoredData>()

/**
 * Initialize demo data for a list
 */
function createDemoList(listId: string): TodoList {
	const now = new Date().toISOString()

	const items: TodoItem[] = [
		{
			id: "item-1",
			listId,
			text: "Learn React 19 useOptimistic",
			completed: true,
			order: 1,
			createdAt: now,
		},
		{
			id: "item-2",
			listId,
			text: "Understand version-based OCC",
			completed: true,
			order: 2,
			createdAt: now,
		},
		{
			id: "item-3",
			listId,
			text: "Implement queue-based optimistic UI",
			completed: false,
			order: 3,
			createdAt: now,
		},
		{
			id: "item-4",
			listId,
			text: "Test conflict resolution",
			completed: false,
			order: 4,
			createdAt: now,
		},
		{
			id: "item-5",
			listId,
			text: "Add undo/redo support",
			completed: false,
			order: 5,
			createdAt: now,
		},
	]

	return {
		id: listId,
		version: 1,
		items,
		updatedAt: now,
		updatedBy: "demo-user",
	}
}

/**
 * Get list from storage or create new one with demo data
 */
export function getList(listId: string): TodoList {
	let stored = storage.get(listId)

	if (!stored) {
		// Initialize with demo data
		const list = createDemoList(listId)
		stored = {
			list,
			history: [],
		}
		storage.set(listId, stored)
	}

	return stored.list
}

/**
 * Update list in storage
 */
export function setList(listId: string, list: TodoList): void {
	const stored = storage.get(listId) || { list, history: [] }
	stored.list = list
	storage.set(listId, stored)
}

/**
 * Get history for a list
 */
export function getHistory(listId: string): TodoDiff[] {
	const stored = storage.get(listId)
	return stored?.history || []
}

/**
 * Add diff to history (with 50-operation limit)
 */
export function addToHistory(listId: string, diff: TodoDiff): void {
	const stored = storage.get(listId)
	if (!stored) {
		return
	}

	// Add to history
	stored.history.push(diff)

	// Enforce 50-operation limit
	if (stored.history.length > 50) {
		stored.history = stored.history.slice(-50)
	}

	storage.set(listId, stored)
}

/**
 * Replace entire history (used for conflict resolution)
 */
export function setHistory(listId: string, history: TodoDiff[]): void {
	const stored = storage.get(listId)
	if (!stored) {
		return
	}

	stored.history = history.slice(-50) // Enforce limit
	storage.set(listId, stored)
}

/**
 * Clear all storage (for testing)
 */
export function clearStorage(): void {
	storage.clear()
}

/**
 * Reset a list to initial demo state (for testing)
 */
export function resetList(listId: string): TodoList {
	const list = createDemoList(listId)
	storage.set(listId, {
		list,
		history: [],
	})
	return list
}
