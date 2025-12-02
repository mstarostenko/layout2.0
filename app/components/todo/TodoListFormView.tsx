/**
 * TodoListFormView - Form-based TodoList component for Approach 2
 *
 * Uses React 19 form actions instead of event handlers
 * - Form submissions trigger optimistic updates
 * - Progressive enhancement support
 * - More verbose but better for accessibility
 */

import type { TodoList } from "~/types/todo"

export interface TodoListFormViewProps {
	list: TodoList
	addItemAction: (formData: FormData) => Promise<void>
	toggleCompleteAction: (formData: FormData) => Promise<void>
	editTextAction: (formData: FormData) => Promise<void>
	deleteItemAction: (formData: FormData) => Promise<void>
	undoAction?: () => Promise<void>
	redoAction?: () => Promise<void>
	canUndo?: boolean
	canRedo?: boolean
}

export function TodoListFormView({
	list,
	addItemAction,
	toggleCompleteAction,
	editTextAction,
	deleteItemAction,
	undoAction,
	redoAction,
	canUndo = false,
	canRedo = false,
}: TodoListFormViewProps) {
	return (
		<div className="mx-auto max-w-2xl p-8">
			{/* Header with undo/redo controls */}
			<div className="mb-6 flex items-center justify-between">
				<div>
					<h1 className="font-bold text-2xl">Todo List Demo (Form-based)</h1>
					<p className="text-gray-600 text-sm">
						Version: {list.version} | Items: {list.items.length}
					</p>
				</div>

				{/* Undo/Redo buttons as forms */}
				{(undoAction || redoAction) && (
					<div className="flex gap-2">
						{undoAction && (
							<form action={undoAction}>
								<button
									type="submit"
									disabled={!canUndo}
									className="rounded bg-gray-200 px-4 py-2 text-sm disabled:opacity-50 hover:bg-gray-300"
									title="Undo (Ctrl+Z)"
								>
									↶ Undo
								</button>
							</form>
						)}
						{redoAction && (
							<form action={redoAction}>
								<button
									type="submit"
									disabled={!canRedo}
									className="rounded bg-gray-200 px-4 py-2 text-sm disabled:opacity-50 hover:bg-gray-300"
									title="Redo (Ctrl+Y)"
								>
									↷ Redo
								</button>
							</form>
						)}
					</div>
				)}
			</div>

			{/* Add item form */}
			<div className="mb-6">
				<form action={addItemAction} className="flex gap-2">
					<input
						type="text"
						name="text"
						placeholder="Add a new todo..."
						className="flex-1 rounded border border-gray-300 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-green-500"
						autoComplete="off"
						required
					/>
					<button
						type="submit"
						className="rounded bg-green-500 px-6 py-2 text-white hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-green-500"
					>
						Add
					</button>
				</form>
			</div>

			{/* Todo items list */}
			<div className="space-y-2">
				{list.items.length === 0 ? (
					<div className="py-8 text-center text-gray-500">
						<p>No todos yet. Add one above!</p>
					</div>
				) : (
					list.items
						.sort((a, b) => a.order - b.order)
						.map((item) => (
							<div
								key={item.id}
								className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-4 hover:border-gray-300"
							>
								{/* Toggle completion form */}
								<form action={toggleCompleteAction}>
									<input type="hidden" name="itemId" value={item.id} />
									<button
										type="submit"
										className="flex h-5 w-5 cursor-pointer items-center justify-center rounded border-2 border-gray-300 text-green-500 hover:border-green-500"
										aria-label={
											item.completed ? "Mark as incomplete" : "Mark as complete"
										}
									>
										{item.completed && (
											<svg
												className="h-4 w-4"
												fill="currentColor"
												viewBox="0 0 20 20"
											>
												<title>Completed</title>
												<path
													fillRule="evenodd"
													d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
													clipRule="evenodd"
												/>
											</svg>
										)}
									</button>
								</form>

								{/* Edit text form */}
								<form action={editTextAction} className="flex-1">
									<input type="hidden" name="itemId" value={item.id} />
									<input
										type="text"
										name="text"
										defaultValue={item.text}
										onBlur={(e) => {
											// Submit form on blur if value changed
											if (e.target.value !== item.text && e.target.value.trim()) {
												e.target.form?.requestSubmit()
											}
										}}
										onKeyDown={(e) => {
											// Submit form on Enter
											if (e.key === "Enter") {
												e.preventDefault()
												e.currentTarget.form?.requestSubmit()
											}
										}}
										className={`w-full border-none bg-transparent px-2 focus:outline-none focus:ring-2 focus:ring-green-500 ${
											item.completed ? "text-gray-500 line-through" : ""
										}`}
									/>
								</form>

								{/* Delete button form */}
								<form action={deleteItemAction}>
									<input type="hidden" name="itemId" value={item.id} />
									<button
										type="submit"
										className="rounded bg-red-50 px-3 py-1 text-red-600 text-sm hover:bg-red-100"
									>
										Delete
									</button>
								</form>
							</div>
						))
				)}
			</div>

			{/* List metadata */}
			<div className="mt-6 rounded bg-gray-50 p-4 text-gray-600 text-xs">
				<div className="grid grid-cols-2 gap-2">
					<div>
						<span className="font-semibold">List ID:</span> {list.id}
					</div>
					<div>
						<span className="font-semibold">Version:</span> {list.version}
					</div>
					<div>
						<span className="font-semibold">Updated:</span>{" "}
						{new Date(list.updatedAt).toLocaleTimeString()}
					</div>
					<div>
						<span className="font-semibold">Updated by:</span> {list.updatedBy}
					</div>
				</div>
			</div>
		</div>
	)
}
