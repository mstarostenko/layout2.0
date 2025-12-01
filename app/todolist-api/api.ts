/**
 * TodoList API Functions
 *
 * Implements version-based Optimistic Concurrency Control (OCC)
 * Uses GraphQL backend for server-side persistence
 */

import type { ApplyTodoDiffInput, ApplyTodoDiffResponse, TodoList } from "~/types/todo"
import { graphqlRequest } from "~/server/graphql"
import { APPLY_TODO_DIFF_MUTATION, GET_TODO_LIST_QUERY } from "~/graphql/queries"

interface ApplyTodoDiffMutationResponse {
	applyTodoDiff: ApplyTodoDiffResponse
}

interface GetTodoListResponse {
	todoList: TodoList
}

/**
 * Apply a diff to a TodoList with version checking
 *
 * This is the main API function that implements OCC:
 * 1. Send diff to GraphQL backend
 * 2. Server checks if client's version matches server's current version
 * 3. If versions don't match → CONFLICT → return latest state
 * 4. If versions match → apply diff, increment version, save
 *
 * @param input - Contains listId, version, and diff to apply
 * @returns Response with ok status and latest state
 */
export async function applyTodoDiffMutation(
	input: ApplyTodoDiffInput,
): Promise<ApplyTodoDiffResponse> {
	const response = await graphqlRequest<ApplyTodoDiffMutationResponse>(
		APPLY_TODO_DIFF_MUTATION,
		{ input },
	)

	return response.applyTodoDiff
}

/**
 * Get a TodoList by ID
 *
 * @param listId - ID of the list to fetch
 * @returns TodoList
 */
export async function getTodoListQuery(listId: string): Promise<TodoList> {
	const response = await graphqlRequest<GetTodoListResponse>(GET_TODO_LIST_QUERY, {
		id: listId,
	})

	return response.todoList
}
