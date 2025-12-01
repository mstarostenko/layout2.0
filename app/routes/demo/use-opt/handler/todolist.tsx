/**
 * Demo: useOptimistic + Event Handler for TodoList
 *
 * Approach 3: Event handlers + startTransition + useOptimistic
 * - React 19's useOptimistic for immediate UI updates
 * - Manual startTransition wrapper (required for non-form actions)
 * - Direct event handlers (onClick, etc.)
 * - No form boilerplate, no queue complexity
 *
 * Best for: Event-driven UIs, button clicks, drag-and-drop
 */

import { useState } from "react"
import { useLoaderData } from "react-router"
import { TodoListView } from "~/components/todo/TodoListView"
import { ConflictToast } from "~/components/shared/ConflictToast"
import { useTodoHandler } from "~/hooks/useTodoHandler"
import { getTodoListQuery } from "~/todolist-api/api"
import type { TodoList } from "~/types/todo"

export function meta() {
	return [
		{ title: "Handler TodoList | Demo" },
		{ name: "description", content: "useOptimistic + Event Handler with TodoList" },
	]
}

export async function loader() {
	const list = await getTodoListQuery("demo-list")
	return { list }
}

export default function HandlerTodoListRoute() {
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
		hasPendingOperations,
		conflictMessage,
	} = useTodoHandler({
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
				hasPendingOperations={hasPendingOperations}
			/>

			<div className="mx-auto mt-8 max-w-2xl rounded-lg bg-purple-50 p-6">
				<h2 className="mb-3 font-bold text-lg text-purple-900">
					Approach 3: useOptimistic + Event Handler
				</h2>
				<div className="space-y-2 text-purple-800 text-sm">
					<p>
						<strong>Pattern:</strong> Event handlers trigger optimistic updates via
						useOptimistic. Manual startTransition wrapper required for proper React
						behavior.
					</p>
					<p>
						<strong>Pros:</strong> Natural for event-driven UIs, no form boilerplate,
						clean component API, works well with drag-and-drop.
					</p>
					<p>
						<strong>Cons:</strong> Must remember startTransition, no progressive
						enhancement, easy to forget wrapper.
					</p>
					<p>
						<strong>Conflict handling:</strong> On version mismatch, client state is
						reset to server state.
					</p>
				</div>
			</div>
		</>
	)
}
