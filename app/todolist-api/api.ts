/**
 * TodoList API Functions
 *
 * Implements version-based Optimistic Concurrency Control (OCC)
 * Simulates server-side behavior with artificial delay
 */

import type { ApplyTodoDiffInput, ApplyTodoDiffResponse } from "~/types/todo"
import { applyTodoDiff } from "~/utils/todo-diff"
import * as storage from "./storage"

/**
 * Artificial delay to simulate network latency
 * Makes optimistic updates visible during demo
 */
const ARTIFICIAL_DELAY_MS = 1000

/**
 * Apply a diff to a TodoList with version checking
 *
 * This is the main API function that implements OCC:
 * 1. Check if client's version matches server's current version
 * 2. If versions don't match → CONFLICT → return latest state
 * 3. If versions match → apply diff, increment version, save
 *
 * @param input - Contains listId, version, and diff to apply
 * @returns Response with ok status and latest state
 */
export async function applyTodoDiffMutation(
	input: ApplyTodoDiffInput,
): Promise<ApplyTodoDiffResponse> {
	// Simulate network delay
	if (ARTIFICIAL_DELAY_MS > 0) {
		await new Promise((resolve) => setTimeout(resolve, ARTIFICIAL_DELAY_MS))
	}

	const { listId, version: clientVersion, diff } = input

	// Get current server state
	const currentList = storage.getList(listId)
	const currentHistory = storage.getHistory(listId)

	// VERSION CHECK: Core of OCC pattern
	if (clientVersion !== currentList.version) {
		// CONFLICT DETECTED
		// Client's version is stale, reject the operation
		return {
			ok: false,
			latestVersion: currentList.version,
			latestList: currentList,
			latestHistory: currentHistory,
		}
	}

	// VERSION MATCHES: Safe to apply diff
	try {
		// Apply the diff to get new state
		const updatedList = applyTodoDiff(currentList, diff)

		// Increment version (critical!)
		updatedList.version = currentList.version + 1
		updatedList.updatedAt = new Date().toISOString()

		// Save to storage
		storage.setList(listId, updatedList)

		// Add to history (with 50-operation limit)
		storage.addToHistory(listId, diff)

		// Get updated history
		const updatedHistory = storage.getHistory(listId)

		// SUCCESS
		return {
			ok: true,
			latestVersion: updatedList.version,
			latestList: updatedList,
			latestHistory: updatedHistory,
		}
	} catch (error) {
		// Error applying diff (shouldn't happen in normal flow)
		// biome-ignore lint/suspicious/noConsole: Server-side error logging
		console.error("Error applying diff:", error)

		// Return current state as fallback
		return {
			ok: false,
			latestVersion: currentList.version,
			latestList: currentList,
			latestHistory: currentHistory,
		}
	}
}

/**
 * Get a TodoList by ID
 * Creates demo list if it doesn't exist
 *
 * @param listId - ID of the list to fetch
 * @returns TodoList
 */
export function getTodoListQuery(listId: string) {
	return storage.getList(listId)
}

/**
 * Reset a list to initial demo state
 * Useful for testing and demos
 *
 * @param listId - ID of the list to reset
 * @returns Reset TodoList
 */
export function resetTodoList(listId: string) {
	return storage.resetList(listId)
}
