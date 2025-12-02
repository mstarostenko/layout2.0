/**
 * Demo: useOptimistic + Queue (Hybrid Approach)
 *
 * Approach 4: useOptimistic with internal queue
 * - React 19's useOptimistic for instant UI updates
 * - Internal queue for sequential execution (prevents conflicts)
 * - Non-blocking UI (operations queued, not blocked)
 * - Best of both worlds: instant feedback + no conflicts
 *
 * This is a hybrid approach combining the benefits of:
 * - Approach 1 (Queue): Sequential execution, no version conflicts
 * - Approach 3 (Handler): useOptimistic for cleaner React 19 API
 */

import { useState } from "react"
import { useLoaderData } from "react-router"
import { TodoListView } from "~/components/todo/TodoListView"
import { ConflictToast } from "~/components/shared/ConflictToast"
import { useTodoOptimisticQueue } from "~/hooks/useTodoOptimisticQueue"
import { getTodoListQuery } from "~/todolist-api/api"
import type { TodoList } from "~/types/todo"

export function meta() {
	return [
		{ title: "Optimistic Queue TodoList | Demo" },
		{ name: "description", content: "Hybrid: useOptimistic + Queue" },
	]
}

export async function loader() {
	const list = await getTodoListQuery("demo-list")
	return { list }
}

export default function OptimisticQueueTodoListRoute() {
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
		queueLength,
		conflictMessage,
	} = useTodoOptimisticQueue({
		listId: "demo-list",
		initialList,
		onConflict: () => {
			setShowConflict(true)
			setTimeout(() => setShowConflict(false), 5000)
		},
	})

	return (
		<>
			<ConflictToast
				show={showConflict || !!conflictMessage}
				message={conflictMessage || "List was modified by another user"}
				onDismiss={() => setShowConflict(false)}
			/>

			{hasQueuedOperations && (
				<div className="fixed bottom-4 right-4 z-50 animate-pulse rounded-lg bg-purple-500 px-4 py-2 text-white shadow-lg">
					<div className="flex items-center gap-2">
						<svg
							className="h-5 w-5 animate-spin"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<title>Processing</title>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
							/>
						</svg>
						<span>Processing {queueLength} operation(s)...</span>
					</div>
				</div>
			)}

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

			<div className="mx-auto mt-8 max-w-2xl rounded-lg bg-purple-50 p-6">
				<h2 className="mb-3 font-bold text-lg text-purple-900">
					Approach 4: useOptimistic + Queue (Hybrid)
				</h2>
				<div className="space-y-2 text-purple-800 text-sm">
					<p>
						<strong>Pattern:</strong> React 19's useOptimistic combined with internal
						operation queue for sequential execution.
					</p>
					<p>
						<strong>Pros:</strong> Instant UI feedback, no blocking, no version conflicts,
						clean React 19 API, non-blocking UI.
					</p>
					<p>
						<strong>Cons:</strong> More complex than pure handler approach, queue overhead.
					</p>
					<p>
						<strong>Conflict handling:</strong> On version mismatch, entire queue is cleared
						and state resets to server.
					</p>
					<p>
						<strong>Best for:</strong> Applications needing both instant feedback AND
						reliable conflict-free operation under concurrent usage.
					</p>
				</div>
			</div>
		</>
	)
}
