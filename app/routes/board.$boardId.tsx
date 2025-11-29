/**
 * Board page route
 * Displays the board and tile explorer for collaborative tile management
 */

import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from "@dnd-kit/core"
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core"
import { useState } from "react"
import { data } from "react-router"
import { z } from "zod"
import { Board } from "~/components/board/Board"
import { TileExplorer } from "~/components/board/TileExplorer"
import { TileItem } from "~/components/board/TileItem"
import { GET_IMPRINT_QUERY, APPLY_DIFF_MUTATION } from "~/graphql/queries"
import { useBoardDiff } from "~/hooks/useBoardDiff"
import { graphqlRequest } from "~/server/graphql"
import type { Imprint } from "~/types/board"
import type { Route } from "./+types/board.$boardId"

export function meta({ params }: Route.MetaArgs) {
	return [
		{ title: `Board ${params.boardId} | Layout` },
		{ name: "description", content: "Collaborative tile board editor" },
	]
}

// Loader: Fetch imprint (board + pool) server-side
interface GetImprintResponse {
	imprint: Imprint
}

export async function loader({ params }: Route.LoaderArgs) {
	const { boardId } = params

	try {
		const response = await graphqlRequest<GetImprintResponse>(GET_IMPRINT_QUERY, { id: boardId })

		return { imprint: response.imprint }
	} catch (error) {
		// biome-ignore lint/suspicious/noConsole: Server-side logging
		console.error("Failed to load imprint:", error)
		throw new Response("Board not found", { status: 404 })
	}
}

// Zod schemas for runtime validation
const PositionSchema = z.object({
	x: z.number(),
	y: z.number(),
})

const DimensionsSchema = z.object({
	width: z.union([z.literal(1), z.literal(2), z.literal(3)]),
	height: z.union([z.literal(1), z.literal(2), z.literal(3)]),
})

const TilePartialSchema = z.object({
	boardId: z.string().optional().nullable(),
	position: PositionSchema.optional().nullable(),
	size: DimensionsSchema.optional().nullable(),
})

const TileDiffSchema = z.object({
	tileId: z.string(),
	before: z.union([TilePartialSchema, z.null()]),
	after: z.union([TilePartialSchema, z.null()]),
	operationType: z.enum(["PLACE_TILE", "RESIZE_TILE", "REMOVE_TILE", "SWAP_TILES"]),
})

const ApplyDiffInputSchema = z.object({
	imprintId: z.string(),
	version: z.number(),
	diff: TileDiffSchema,
})

// Action: Handle mutations (applyDiff, undo, redo)
export async function action({ request }: Route.ActionArgs) {
	const formData = await request.formData()
	const intent = formData.get("intent") as string

	// All intents use applyDiff mutation (including undo/redo)
	if (intent === "applyDiff" || intent === "undo" || intent === "redo") {
		const inputJson = formData.get("input") as string
		const input = ApplyDiffInputSchema.parse(JSON.parse(inputJson))

		try {
			// DEMO: Add artificial delay to see optimistic UI in action
			// Set to 0 to disable, or any milliseconds value (e.g., 2000 for 2 seconds)
			const ARTIFICIAL_DELAY_MS = 2000

			if (ARTIFICIAL_DELAY_MS > 0) {
				// biome-ignore lint/suspicious/noConsole: Demo logging
				console.log(`⏱️  Simulating ${ARTIFICIAL_DELAY_MS}ms network delay for ${intent}...`)
				await new Promise((resolve) => setTimeout(resolve, ARTIFICIAL_DELAY_MS))
			}

			const response = await graphqlRequest<{ applyDiff: any }>(APPLY_DIFF_MUTATION, { input })

			return data({
				ok: true,
				...response.applyDiff,
			})
		} catch (error) {
			// biome-ignore lint/suspicious/noConsole: Server-side logging
			console.error("applyDiff mutation failed:", error)
			return data(
				{
					ok: false,
					error: error instanceof Error ? error.message : "Unknown error",
				},
				{ status: 400 },
			)
		}
	}

	return data({ error: "Invalid intent" }, { status: 400 })
}

export default function BoardPage({ params }: Route.ComponentProps) {
	const { boardId } = params
	const [showConflictToast, setShowConflictToast] = useState(false)
	const [activeDragId, setActiveDragId] = useState<string | null>(null)

	const {
		board,
		pool,
		loading,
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
			<div className="flex h-screen overflow-hidden">
				{/* Conflict notification toast */}
				{showConflictToast && conflictMessage && (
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
								<div className="text-sm">{conflictMessage}</div>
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
				<TileExplorer tiles={pool} loading={loading} />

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
						hasPendingOperations={isPending}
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
