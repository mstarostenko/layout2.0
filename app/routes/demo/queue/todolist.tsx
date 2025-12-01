/**
 * Demo: Queue-based TodoList with useMemo
 *
 * Approach 1: Operation queue with sequential execution
 * - FIFO queue for operations
 * - useMemo for computing optimistic state
 * - Sequential one-at-a-time processing
 * - Conflict resolution: clear entire queue
 *
 * This is the simplest and most predictable approach for optimistic UI.
 * Operations execute one at a time, preventing race conditions.
 */

import { useState } from "react"
import { useLoaderData } from "react-router"
import { TodoListView } from "~/components/todo/TodoListView"
import { ConflictToast } from "~/components/shared/ConflictToast"
import { useTodoQueue } from "~/hooks/useTodoQueue"
import { getTodoListQuery } from "~/todolist-api/api"
import type { TodoList } from "~/types/todo"

export function meta() {
	return [
		{ title: "Queue TodoList | Demo" },
		{ name: "description", content: "Queue-based optimistic UI with TodoList" },
	]
}

export async function loader() {
	const list = await getTodoListQuery("demo-list")
	return { list }
}

export default function QueueTodoListRoute() {
	const { list: initialList } = useLoaderData<typeof loader>()
	const [showConflict, setShowConflict] = useState(false)

	const {
		list,
		addItem,
		toggleComplete,
		editText,
		deleteItem,
		undo,
		redo,
		canUndo,
		canRedo,
		hasQueuedOperations,
		conflictMessage,
	} = useTodoQueue({
		listId: "demo-list",
		initialList,
		onConflict: () => {
			setShowConflict(true)
			setTimeout(() => setShowConflict(false), 5000)
		},
	})

	return (
		<>
			{/* Conflict notification toast */}
			<ConflictToast
				show={showConflict || !!conflictMessage}
				message={conflictMessage || "List was modified by another user"}
				onDismiss={() => setShowConflict(false)}
			/>

			{/* Main todo list view */}
			<TodoListView
				list={list}
				onAddItem={addItem}
				onToggleComplete={toggleComplete}
				onEditText={editText}
				onDeleteItem={deleteItem}
				onUndo={undo}
				onRedo={redo}
				canUndo={canUndo}
				canRedo={canRedo}
				hasPendingOperations={hasQueuedOperations}
			/>

			{/* Approach description */}
			<div className="mx-auto mt-8 max-w-2xl rounded-lg bg-blue-50 p-6">
				<h2 className="mb-3 font-bold text-lg text-blue-900">
					Approach 1: Queue-based with useMemo
				</h2>
				<div className="space-y-2 text-blue-800 text-sm">
					<p>
						<strong>Pattern:</strong> Operations are added to a FIFO queue and executed
						sequentially. The optimistic state is computed using useMemo by applying all
						pending diffs to the server state.
					</p>
					<p>
						<strong>Pros:</strong> Simple to reason about, no race conditions, guaranteed
						sequential execution, predictable behavior.
					</p>
					<p>
						<strong>Cons:</strong> Cannot parallelize operations, long operations block
						subsequent ones.
					</p>
					<p>
						<strong>Conflict handling:</strong> On version mismatch, the entire queue is
						cleared and the list is reset to server state.
					</p>
				</div>
			</div>
		</>
	)
}
