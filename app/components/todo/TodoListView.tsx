/**
 * TodoListView - Main container for displaying todo list
 *
 * Displays list items with controls for add/edit/delete/toggle
 * Includes undo/redo controls and sync indicator
 */

import type { TodoList } from "~/types/todo"

export interface TodoListViewProps {
	list: TodoList
	onAddItem: (text: string) => void
	onToggleComplete: (itemId: string) => void
	onEditText: (itemId: string, newText: string) => void
	onDeleteItem: (itemId: string) => void
	onUndo?: () => void
	onRedo?: () => void
	canUndo?: boolean
	canRedo?: boolean
	hasPendingOperations?: boolean
}

export function TodoListView({
	list,
	onAddItem,
	onToggleComplete,
	onEditText,
	onDeleteItem,
	onUndo,
	onRedo,
	canUndo = false,
	canRedo = false,
	hasPendingOperations = false,
}: TodoListViewProps) {
	return (
		<div className="mx-auto max-w-2xl p-8">
			{/* Header with undo/redo controls */}
			<div className="mb-6 flex items-center justify-between">
				<div>
					<h1 className="font-bold text-2xl">Todo List Demo</h1>
					<p className="text-gray-600 text-sm">
						Version: {list.version} | Items: {list.items.length}
					</p>
				</div>

				{/* Undo/Redo buttons */}
				{(onUndo || onRedo) && (
					<div className="flex gap-2">
						<button
							type="button"
							onClick={onUndo}
							disabled={!canUndo}
							className="rounded bg-gray-200 px-4 py-2 text-sm disabled:opacity-50 hover:bg-gray-300"
							title="Undo (Ctrl+Z)"
						>
							↶ Undo
						</button>
						<button
							type="button"
							onClick={onRedo}
							disabled={!canRedo}
							className="rounded bg-gray-200 px-4 py-2 text-sm disabled:opacity-50 hover:bg-gray-300"
							title="Redo (Ctrl+Y)"
						>
							↷ Redo
						</button>
					</div>
				)}
			</div>

			{/* Sync indicator */}
			{hasPendingOperations && (
				<div className="mb-4 animate-pulse rounded-lg bg-blue-100 p-3 text-blue-800 text-sm">
					<div className="flex items-center gap-2">
						<svg className="h-4 w-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<title>Syncing</title>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
							/>
						</svg>
						<span>Syncing with server...</span>
					</div>
				</div>
			)}

			{/* Add item form */}
			<div className="mb-6">
				<form
					onSubmit={(e) => {
						e.preventDefault()
						const form = e.currentTarget
						const input = form.elements.namedItem("newTodo") as HTMLInputElement
						const text = input.value.trim()
						if (text) {
							onAddItem(text)
							input.value = ""
						}
					}}
					className="flex gap-2"
				>
					<input
						type="text"
						name="newTodo"
						placeholder="Add a new todo..."
						className="flex-1 rounded border border-gray-300 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
						autoComplete="off"
					/>
					<button
						type="submit"
						className="rounded bg-blue-500 px-6 py-2 text-white hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
								{/* Checkbox */}
								<input
									type="checkbox"
									checked={item.completed}
									onChange={() => onToggleComplete(item.id)}
									className="h-5 w-5 cursor-pointer rounded border-gray-300 text-blue-500 focus:ring-2 focus:ring-blue-500"
								/>

								{/* Text input (editable) */}
								<input
									type="text"
									value={item.text}
									onChange={(e) => onEditText(item.id, e.target.value)}
									className={`flex-1 border-none bg-transparent px-2 focus:outline-none focus:ring-2 focus:ring-blue-500 ${
										item.completed ? "text-gray-500 line-through" : ""
									}`}
								/>

								{/* Delete button */}
								<button
									type="button"
									onClick={() => onDeleteItem(item.id)}
									className="rounded bg-red-50 px-3 py-1 text-red-600 text-sm hover:bg-red-100"
								>
									Delete
								</button>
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
