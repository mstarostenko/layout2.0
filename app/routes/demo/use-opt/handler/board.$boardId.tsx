/**
 * Demo: useOptimistic + Event Handler for Board
 *
 * Approach 3: Event handlers + startTransition + useOptimistic
 * - React 19's useOptimistic for immediate UI updates
 * - Manual startTransition wrapper (required for non-form actions)
 * - Direct event handlers (drag-and-drop, resize, etc.)
 * - No form boilerplate, no queue complexity
 *
 * This uses the existing useBoardDiff hook, which is a perfect example
 * of this approach.
 */

import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from "@dnd-kit/core"
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core"
import { useState } from "react"
import { Board } from "~/components/board/Board"
import { TileExplorer } from "~/components/board/TileExplorer"
import { TileItem } from "~/components/board/TileItem"
import { ConflictToast } from "~/components/shared/ConflictToast"
import { GET_IMPRINT_QUERY } from "~/graphql/queries"
import { useBoardDiff } from "~/hooks/useBoardDiff"
import { graphqlRequest } from "~/server/graphql"
import type { Imprint } from "~/types/board"

export function meta({ params }: { params: { boardId: string } }) {
	return [
		{ title: `Handler Board ${params.boardId} | Demo` },
		{ name: "description", content: "useOptimistic + Event Handler with Board" },
	]
}

interface GetImprintResponse {
	imprint: Imprint
}

export async function loader({ params }: { params: { boardId: string } }) {
	const { boardId } = params

	try {
		const response = await graphqlRequest<GetImprintResponse>(GET_IMPRINT_QUERY, {
			id: boardId,
		})

		return { imprint: response.imprint }
	} catch (error) {
		// biome-ignore lint/suspicious/noConsole: Server-side logging
		console.error("Failed to load imprint:", error)
		throw new Response("Board not found", { status: 404 })
	}
}

export default function HandlerBoardPage({ params }: { params: { boardId: string } }) {
	const { boardId } = params
	const [showConflictToast, setShowConflictToast] = useState(false)
	const [activeDragId, setActiveDragId] = useState<string | null>(null)

	const {
		board,
		pool,
		isPending,
		conflictMessage,
		placeTile,
		resizeTile,
		undo,
		redo,
		canUndo,
		canRedo,
	} = useBoardDiff({
		boardId,
		onConflict: (_board, _history) => {
			setShowConflictToast(true)
			setTimeout(() => setShowConflictToast(false), 5000)
		},
	})

	const sensors = useSensors(
		useSensor(PointerSensor, {
			activationConstraint: {
				distance: 8,
			},
		}),
	)

	function handleDragStart(event: DragStartEvent) {
		setActiveDragId(event.active.id as string)
	}

	function handleDragEnd(event: DragEndEvent) {
		const { active, over } = event
		setActiveDragId(null)

		if (over && over.data.current?.type === "cell" && over.data.current?.isEmpty) {
			const tileId = active.id as string
			const { x, y } = over.data.current
			placeTile(tileId, { x, y })
		}
	}

	if (!board) {
		return (
			<div className="flex h-screen items-center justify-center">
				<div className="text-center">
					<div className="mb-2 font-bold text-2xl text-red-600">Board Not Found</div>
					<div className="text-gray-600">Board with ID "{boardId}" does not exist</div>
				</div>
			</div>
		)
	}

	const activeTile = activeDragId ? pool.find((t) => t.id === activeDragId) : null

	return (
		<DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
			<div className="flex h-screen overflow-hidden" suppressHydrationWarning>
				{isPending && (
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
							<span>Processing...</span>
						</div>
					</div>
				)}

				<ConflictToast
					show={showConflictToast || !!conflictMessage}
					message={conflictMessage || "Board was modified by another user"}
					onDismiss={() => setShowConflictToast(false)}
				/>

				<TileExplorer tiles={pool} loading={false} />

				<div className="flex-1 overflow-auto bg-white p-8">
					<Board
						board={board}
						tiles={pool}
						onTileDrop={(tileId, x, y) => {
							placeTile(tileId, { x, y })
						}}
						onTileResize={(tileId, newSize) => {
							resizeTile(tileId, {
								width: newSize.width as 1 | 2 | 3,
								height: newSize.height as 1 | 2 | 3,
							})
						}}
						hasPendingOperations={isPending}
						onUndo={undo}
						onRedo={redo}
						canUndo={canUndo}
						canRedo={canRedo}
					/>

					<div className="mt-8 rounded-lg bg-purple-50 p-6">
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
				</div>
			</div>

			<DragOverlay>{activeTile ? <TileItem tile={activeTile} isDragging={true} /> : null}</DragOverlay>
		</DndContext>
	)
}
