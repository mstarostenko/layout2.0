/**
 * Demo: useOptimistic + Form Tag (Approach 2)
 *
 * React 19's useOptimistic with form actions
 * - Form submissions trigger optimistic updates
 * - No manual startTransition needed (forms handle it)
 * - Progressive enhancement support
 * - More verbose but better for accessibility
 *
 * Best for: Form-heavy apps, progressive enhancement
 */

import { useState } from "react"
import { useLoaderData } from "react-router"
import { TodoListFormView } from "~/components/todo/TodoListFormView"
import { ConflictToast } from "~/components/shared/ConflictToast"
import { useTodoForm } from "~/hooks/useTodoForm"
import { getTodoListQuery } from "~/todolist-api/api"
import type { TodoList } from "~/types/todo"

export function meta() {
	return [
		{ title: "Form-based TodoList | Demo" },
		{ name: "description", content: "Approach 2: useOptimistic + Form Tag" },
	]
}

export async function loader() {
	const list = await getTodoListQuery("demo-list")
	return { list }
}

export default function FormTodoListRoute() {
	const { list: initialList } = useLoaderData<typeof loader>()
	const [showConflict, setShowConflict] = useState(false)

	const {
		list,
		conflictMessage,
		addItemAction,
		toggleCompleteAction,
		editTextAction,
		deleteItemAction,
		undoAction,
		redoAction,
		canUndo,
		canRedo,
	} = useTodoForm({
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

			<TodoListFormView
				list={list}
				addItemAction={addItemAction}
				toggleCompleteAction={toggleCompleteAction}
				editTextAction={editTextAction}
				deleteItemAction={deleteItemAction}
				undoAction={undoAction}
				redoAction={redoAction}
				canUndo={canUndo}
				canRedo={canRedo}
			/>

			<div className="mx-auto mt-8 max-w-2xl rounded-lg bg-green-50 p-6">
				<h2 className="mb-3 font-bold text-green-900 text-lg">
					Approach 2: useOptimistic + Form Tag
				</h2>
				<div className="space-y-2 text-green-800 text-sm">
					<p>
						<strong>Pattern:</strong> React 19's useOptimistic combined with form
						submissions. Forms automatically handle transitions.
					</p>
					<p>
						<strong>Pros:</strong> Idiomatic React 19, progressive enhancement,
						no manual startTransition, works with server actions.
					</p>
					<p>
						<strong>Cons:</strong> Verbose form boilerplate, unnatural for
						drag-and-drop, many hidden inputs needed.
					</p>
					<p>
						<strong>Conflict handling:</strong> On version mismatch, state resets
						to server.
					</p>
					<p>
						<strong>Best for:</strong> Form-heavy applications, apps requiring
						progressive enhancement and accessibility.
					</p>
				</div>
			</div>
		</>
	)
}
