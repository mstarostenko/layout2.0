/**
 * Board page route with operation queue
 * Demonstrates queue-based optimistic updates with sequential execution
 */

import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from "@dnd-kit/core"
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core"
import { useState } from "react"
import { Board } from "~/components/board/Board"
import { TileExplorer } from "~/components/board/TileExplorer"
import { TileItem } from "~/components/board/TileItem"
import { GET_IMPRINT_QUERY } from "~/graphql/queries"
import { useBoardQueue } from "~/hooks/useBoardQueue"
import { graphqlRequest } from "~/server/graphql"
import type { Imprint } from "~/types/board"
import type { Route } from "./+types/use-optimistic-queue.$boardId"

export function meta({ params }: Route.MetaArgs) {
	return [
		{ title: `Queue Board ${params.boardId} | Layout` },
		{ name: "description", content: "Collaborative tile board with operation queue" },
	]
}

// Loader: Fetch imprint (board + pool) server-side
interface GetImprintResponse {
	imprint: Imprint
}

export async function loader({ params }: Route.LoaderArgs) {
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

export default function QueueBoardPage({ params }: Route.ComponentProps) {
	const { boardId } = params
	const [showConflictToast, setShowConflictToast] = useState(false)
	const [activeDragId, setActiveDragId] = useState<string | null>(null)

	const {
		board,
		pool,
		queueLength,
		hasQueuedOperations,
		isPending,
		conflictMessage,
		placeTile,
		resizeTile,
		undo,
		redo,
		canUndo,
		canRedo,
	} = useBoardQueue({
		boardId,
		onConflict: (_board, _history) => {
			setShowConflictToast(true)
			// Auto-hide after 5 seconds
			setTimeout(() => setShowConflictToast(false), 5000)
		},
	})

	// Set up drag-and-drop sensors
	const sensors = useSensors(
		useSensor(PointerSensor, {
			activationConstraint: {
				distance: 8, // 8px movement required before drag starts
			},
		}),
	)

	// Handle drag start
	function handleDragStart(event: DragStartEvent) {
		setActiveDragId(event.active.id as string)
	}

	// Handle drag end
	function handleDragEnd(event: DragEndEvent) {
		const { active, over } = event
		setActiveDragId(null)

		// Check if dropped over a valid cell
		if (over && over.data.current?.type === "cell" && over.data.current?.isEmpty) {
			const tileId = active.id as string
			const { x, y } = over.data.current
			placeTile(tileId, { x, y })
		}
	}

	// Loader handles loading state, error boundary handles errors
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

	// Get the active tile for drag overlay
	const activeTile = activeDragId ? pool.find((t) => t.id === activeDragId) : null

	return (
		<DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
			<div className="flex h-screen overflow-hidden" suppressHydrationWarning>
				{/* Queue status indicator (NEW) */}
				{hasQueuedOperations && (
					<div className="fixed bottom-4 right-4 z-50 animate-pulse rounded-lg bg-blue-500 px-4 py-2 text-white shadow-lg">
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

				{/* Conflict notification toast */}
				{(showConflictToast || conflictMessage) && (
					<div className="fixed top-4 right-4 z-50 max-w-md animate-slide-in rounded-lg bg-red-500 px-6 py-4 text-white shadow-lg">
						<div className="flex items-start gap-3">
							<svg className="h-6 w-6 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<title>Warning</title>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
								/>
							</svg>
							<div>
								<div className="mb-1 font-semibold">Conflict Detected</div>
								<div className="text-sm">
									{conflictMessage || "Board was modified by another user"}
								</div>
							</div>
							<button
								type="button"
								onClick={() => setShowConflictToast(false)}
								className="ml-auto text-white hover:text-gray-200"
							>
								<svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
									<title>Close</title>
									<path
										fillRule="evenodd"
										d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
										clipRule="evenodd"
									/>
								</svg>
							</button>
						</div>
					</div>
				)}

				{/* Left sidebar: TileExplorer */}
				<TileExplorer tiles={pool} loading={false} />

				{/* Main content: Board */}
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
						hasPendingOperations={isPending || hasQueuedOperations}
						onUndo={undo}
						onRedo={redo}
						canUndo={canUndo}
						canRedo={canRedo}
					/>
				</div>
			</div>

			{/* Drag overlay for visual feedback */}
			<DragOverlay>{activeTile ? <TileItem tile={activeTile} isDragging={true} /> : null}</DragOverlay>
		</DndContext>
	)
}
