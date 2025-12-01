/**
 * Demo Showcase - Concurrent Optimistic UI Approaches
 *
 * Navigation page for 5 different implementations of optimistic UI patterns.
 * Each approach is demonstrated with both Board (complex) and TodoList (simple) versions.
 */

import { Link } from "react-router"

export function meta() {
	return [
		{ title: "Concurrent Optimistic UI Demo | Layout" },
		{ name: "description", content: "Showcase of 5 different optimistic UI patterns" },
	]
}

export default function DemoIndexRoute() {
	return (
		<div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 py-12">
			<div className="container mx-auto max-w-6xl px-6">
				{/* Header */}
				<div className="mb-12 text-center">
					<h1 className="mb-4 font-bold text-4xl text-gray-900">
						Concurrent Optimistic UI Demo
					</h1>
					<p className="mx-auto max-w-2xl text-gray-600 text-lg">
						5 different approaches to implementing optimistic UI updates with conflict
						resolution. Each demonstrated with both a complex Board feature and a simple
						TodoList.
					</p>
				</div>

				{/* Key Concepts */}
				<div className="mb-12 rounded-lg bg-white p-6 shadow-md">
					<h2 className="mb-4 font-bold text-xl text-gray-900">Key Concepts</h2>
					<div className="grid gap-4 md:grid-cols-3">
						<div className="rounded-lg bg-blue-50 p-4">
							<div className="mb-2 font-semibold text-blue-900">
								Version-based OCC
							</div>
							<div className="text-blue-800 text-sm">
								Optimistic Concurrency Control using version numbers to detect conflicts
							</div>
						</div>
						<div className="rounded-lg bg-green-50 p-4">
							<div className="mb-2 font-semibold text-green-900">
								Diff Pattern
							</div>
							<div className="text-green-800 text-sm">
								Operations represented as before/after state changes for undo/redo support
							</div>
						</div>
						<div className="rounded-lg bg-purple-50 p-4">
							<div className="mb-2 font-semibold text-purple-900">
								Authoritative Server
							</div>
							<div className="text-purple-800 text-sm">
								On conflict, client state is discarded and reset to server truth
							</div>
						</div>
					</div>
				</div>

				{/* Approaches */}
				<div className="space-y-6">
					{/* Approach 1: Queue */}
					<div className="overflow-hidden rounded-lg bg-white shadow-md">
						<div className="bg-gradient-to-r from-blue-500 to-blue-600 p-6 text-white">
							<div className="mb-2 font-bold text-2xl">
								1. Queue-based with useMemo
							</div>
							<div className="text-blue-100">
								Sequential FIFO queue, optimistic state via useMemo
							</div>
						</div>
						<div className="p-6">
							<div className="mb-4 grid gap-4 md:grid-cols-2">
								<div>
									<div className="mb-2 font-semibold text-gray-900">✅ Pros</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• No race conditions (sequential execution)</li>
										<li>• Simple to reason about</li>
										<li>• Predictable behavior</li>
										<li>• Guaranteed operation order</li>
									</ul>
								</div>
								<div>
									<div className="mb-2 font-semibold text-gray-900">❌ Cons</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• Cannot parallelize operations</li>
										<li>• Long operations block queue</li>
										<li>• More state management code</li>
									</ul>
								</div>
							</div>
							<div className="mb-4 rounded bg-gray-50 p-4 text-gray-700 text-sm">
								<strong>Pattern:</strong> Operations added to FIFO queue, processed one at
								a time. Optimistic state computed by applying all pending diffs to server
								state using useMemo.
							</div>
							<div className="flex gap-3">
								<Link
									to="/demo/queue/todolist"
									className="flex-1 rounded-lg bg-blue-500 px-6 py-3 text-center font-semibold text-white transition-colors hover:bg-blue-600"
								>
									TodoList Demo
								</Link>
								<Link
									to="/demo/queue/board/demo-board"
									className="flex-1 rounded-lg border-2 border-blue-500 px-6 py-3 text-center font-semibold text-blue-600 transition-colors hover:bg-blue-50"
								>
									Board Demo
								</Link>
							</div>
						</div>
					</div>

					{/* Approach 2: Form */}
					<div className="overflow-hidden rounded-lg bg-white shadow-md">
						<div className="bg-gradient-to-r from-green-500 to-green-600 p-6 text-white">
							<div className="mb-2 font-bold text-2xl">
								2. useOptimistic + Form Tag
							</div>
							<div className="text-green-100">
								React 19 useOptimistic with form actions
							</div>
						</div>
						<div className="p-6">
							<div className="mb-4 grid gap-4 md:grid-cols-2">
								<div>
									<div className="mb-2 font-semibold text-gray-900">✅ Pros</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• Idiomatic React 19 pattern</li>
										<li>• Progressive enhancement support</li>
										<li>• No manual startTransition needed</li>
										<li>• Works with server actions</li>
									</ul>
								</div>
								<div>
									<div className="mb-2 font-semibold text-gray-900">❌ Cons</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• Verbose form boilerplate</li>
										<li>• Unnatural for drag-and-drop</li>
										<li>• Many hidden inputs needed</li>
									</ul>
								</div>
							</div>
							<div className="mb-4 rounded bg-gray-50 p-4 text-gray-700 text-sm">
								<strong>Pattern:</strong> Form submissions trigger optimistic updates via
								useOptimistic. React handles transitions automatically with form actions.
							</div>
							<div className="flex gap-3">
								<Link
									to="/demo/use-opt/in-form/todolist"
									className="flex-1 rounded-lg bg-green-500 px-6 py-3 text-center font-semibold text-white transition-colors hover:bg-green-600"
								>
									TodoList Demo
								</Link>
								<Link
									to="/demo/use-opt/in-form/board/demo-board"
									className="flex-1 rounded-lg border-2 border-green-500 px-6 py-3 text-center font-semibold text-green-600 transition-colors hover:bg-green-50"
								>
									Board Demo
								</Link>
							</div>
						</div>
					</div>

					{/* Approach 3: Handler */}
					<div className="overflow-hidden rounded-lg bg-white shadow-md">
						<div className="bg-gradient-to-r from-purple-500 to-purple-600 p-6 text-white">
							<div className="mb-2 font-bold text-2xl">
								3. useOptimistic + Event Handler
							</div>
							<div className="text-purple-100">
								React 19 useOptimistic with startTransition
							</div>
						</div>
						<div className="p-6">
							<div className="mb-4 grid gap-4 md:grid-cols-2">
								<div>
									<div className="mb-2 font-semibold text-gray-900">✅ Pros</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• Natural for event-driven UIs</li>
										<li>• No form boilerplate</li>
										<li>• Clean component API</li>
										<li>• Works well with drag-and-drop</li>
									</ul>
								</div>
								<div>
									<div className="mb-2 font-semibold text-gray-900">❌ Cons</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• Must remember startTransition</li>
										<li>• No progressive enhancement</li>
										<li>• Easy to forget wrapper</li>
									</ul>
								</div>
							</div>
							<div className="mb-4 rounded bg-gray-50 p-4 text-gray-700 text-sm">
								<strong>Pattern:</strong> Event handlers trigger optimistic updates via
								useOptimistic. Manual startTransition wrapper required for proper React
								behavior.
							</div>
							<div className="flex gap-3">
								<Link
									to="/demo/use-opt/handler/todolist"
									className="flex-1 rounded-lg bg-purple-500 px-6 py-3 text-center font-semibold text-white transition-colors hover:bg-purple-600"
								>
									TodoList Demo
								</Link>
								<Link
									to="/demo/use-opt/handler/board/demo-board"
									className="flex-1 rounded-lg border-2 border-purple-500 px-6 py-3 text-center font-semibold text-purple-600 transition-colors hover:bg-purple-50"
								>
									Board Demo
								</Link>
							</div>
						</div>
					</div>

					{/* Approach 4: RR Action */}
					<div className="overflow-hidden rounded-lg bg-white shadow-md">
						<div className="bg-gradient-to-r from-orange-500 to-orange-600 p-6 text-white">
							<div className="mb-2 font-bold text-2xl">
								4. useOptimistic + React Router Actions
							</div>
							<div className="text-orange-100">
								React Router idioms with useOptimistic
							</div>
						</div>
						<div className="p-6">
							<div className="mb-4 grid gap-4 md:grid-cols-2">
								<div>
									<div className="mb-2 font-semibold text-gray-900">✅ Pros</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• Idiomatic React Router v7</li>
										<li>• Type-safe with Route types</li>
										<li>• Automatic loader revalidation</li>
										<li>• Server-side validation in action</li>
									</ul>
								</div>
								<div>
									<div className="mb-2 font-semibold text-gray-900">❌ Cons</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• More boilerplate (loader + action)</li>
										<li>• Two round-trips per operation</li>
										<li>• Action needs to fetch state</li>
									</ul>
								</div>
							</div>
							<div className="mb-4 rounded bg-gray-50 p-4 text-gray-700 text-sm">
								<strong>Pattern:</strong> Mutations via React Router actions with useFetcher.
								Optimistic updates via useOptimistic. Loader revalidation syncs server state.
							</div>
							<div className="flex gap-3">
								<Link
									to="/demo/use-opt/action/todolist"
									className="flex-1 rounded-lg bg-orange-500 px-6 py-3 text-center font-semibold text-white transition-colors hover:bg-orange-600"
								>
									TodoList Demo
								</Link>
								<Link
									to="/demo/use-opt/action/board/demo-board"
									className="flex-1 rounded-lg border-2 border-orange-500 px-6 py-3 text-center font-semibold text-orange-600 transition-colors hover:bg-orange-50"
								>
									Board Demo
								</Link>
							</div>
						</div>
					</div>

					{/* Approach 5: Pending UI */}
					<div className="overflow-hidden rounded-lg bg-white shadow-md">
						<div className="bg-gradient-to-r from-red-500 to-red-600 p-6 text-white">
							<div className="mb-2 font-bold text-2xl">
								5. Remix Pending UI (No Optimistic Updates)
							</div>
							<div className="text-red-100">
								Fetcher + Navigation patterns with pending indicators
							</div>
						</div>
						<div className="p-6">
							<div className="mb-4 grid gap-4 md:grid-cols-2">
								<div>
									<div className="mb-2 font-semibold text-gray-900">✅ Pros</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• Simple (no optimistic state)</li>
										<li>• Idiomatic Remix/React Router</li>
										<li>• Progressive enhancement</li>
										<li>• Both fetcher and navigation modes</li>
									</ul>
								</div>
								<div>
									<div className="mb-2 font-semibold text-gray-900">❌ Cons</div>
									<ul className="space-y-1 text-gray-700 text-sm">
										<li>• NO instant feedback</li>
										<li>• Slower perceived performance</li>
										<li>• Users wait for server response</li>
										<li>• Not suitable for real-time feel</li>
									</ul>
								</div>
							</div>
							<div className="mb-4 rounded bg-gray-50 p-4 text-gray-700 text-sm">
								<strong>Pattern:</strong> NO optimistic updates. Uses useFetcher and
								useNavigation for pending states. Shows loading indicators while waiting for
								server response.
							</div>
							<div className="flex gap-3">
								<Link
									to="/demo/remix-pending-ui/todolist"
									className="flex-1 rounded-lg bg-red-500 px-6 py-3 text-center font-semibold text-white transition-colors hover:bg-red-600"
								>
									TodoList Demo
								</Link>
								<Link
									to="/demo/remix-pending-ui/board/demo-board"
									className="flex-1 rounded-lg border-2 border-red-500 px-6 py-3 text-center font-semibold text-red-600 transition-colors hover:bg-red-50"
								>
									Board Demo
								</Link>
							</div>
						</div>
					</div>
				</div>

				{/* Comparison Table */}
				<div className="mt-12 overflow-hidden rounded-lg bg-white shadow-md">
					<div className="bg-gray-800 p-6 text-white">
						<h2 className="font-bold text-2xl">Quick Comparison</h2>
					</div>
					<div className="overflow-x-auto">
						<table className="w-full">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-6 py-3 text-left font-semibold text-gray-900 text-xs uppercase tracking-wider">
										Approach
									</th>
									<th className="px-6 py-3 text-left font-semibold text-gray-900 text-xs uppercase tracking-wider">
										Best For
									</th>
									<th className="px-6 py-3 text-left font-semibold text-gray-900 text-xs uppercase tracking-wider">
										Complexity
									</th>
									<th className="px-6 py-3 text-left font-semibold text-gray-900 text-xs uppercase tracking-wider">
										UX Quality
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-gray-200 bg-white">
								<tr>
									<td className="whitespace-nowrap px-6 py-4 font-medium text-gray-900 text-sm">
										1. Queue
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">
										Complex operations, order matters
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">High</td>
									<td className="px-6 py-4 text-gray-700 text-sm">⭐⭐⭐⭐⭐</td>
								</tr>
								<tr>
									<td className="whitespace-nowrap px-6 py-4 font-medium text-gray-900 text-sm">
										2. Form
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">
										Form-heavy apps, progressive enhancement
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">Medium</td>
									<td className="px-6 py-4 text-gray-700 text-sm">⭐⭐⭐⭐</td>
								</tr>
								<tr>
									<td className="whitespace-nowrap px-6 py-4 font-medium text-gray-900 text-sm">
										3. Handler
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">
										Event-driven UIs, drag-and-drop
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">Low</td>
									<td className="px-6 py-4 text-gray-700 text-sm">⭐⭐⭐⭐⭐</td>
								</tr>
								<tr>
									<td className="whitespace-nowrap px-6 py-4 font-medium text-gray-900 text-sm">
										4. RR Action
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">
										React Router apps, type safety
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">Medium</td>
									<td className="px-6 py-4 text-gray-700 text-sm">⭐⭐⭐⭐</td>
								</tr>
								<tr>
									<td className="whitespace-nowrap px-6 py-4 font-medium text-gray-900 text-sm">
										5. Pending UI
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">
										Simple apps, minimal complexity
									</td>
									<td className="px-6 py-4 text-gray-700 text-sm">Very Low</td>
									<td className="px-6 py-4 text-gray-700 text-sm">⭐⭐</td>
								</tr>
							</tbody>
						</table>
					</div>
				</div>

				{/* Footer */}
				<div className="mt-12 rounded-lg bg-white p-6 text-center shadow-md">
					<p className="text-gray-600">
						All approaches support version-based OCC, conflict resolution, and undo/redo.
					</p>
					<p className="mt-2 text-gray-500 text-sm">
						Test multi-user scenarios by opening the same demo in multiple tabs.
					</p>
				</div>
			</div>
		</div>
	)
}
