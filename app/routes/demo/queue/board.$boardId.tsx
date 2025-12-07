/**
 * Demo: Queue-based Board with useMemo
 *
 * Approach 1: Operation queue with sequential execution
 * - FIFO queue for tile operations (place, resize, remove)
 * - useMemo for computing optimistic imprint state
 * - Sequential one-at-a-time processing
 * - Conflict resolution: clear entire queue
 *
 * This uses the existing useBoardQueue hook from the main Board feature.
 */

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { useState } from "react";
import type { ShouldRevalidateFunction } from "react-router";
import { Board } from "~/features/board/components/layoutEditor/board/Board";
import { TileExplorer } from "~/features/board/components/layoutEditor/TileExplorer/TileExplorer";
import { TileItem } from "~/features/board/components/layoutEditor/TileExplorer/TileItem";
import { ConflictToast } from "~/components/shared/ConflictToast";
import {
  APPLY_AREA_CHANGES_MUTATION,
  APPLY_ROW_CHANGES_MUTATION,
  APPLY_SECTION_CHANGES_MUTATION,
  GET_IMPRINT_QUERY,
} from "~/graphql/queries";
import { useBoard } from "~/features/board/components/layoutEditor/board/hooks/useBoard";
import { graphqlRequest } from "~/server/graphql";
import type { Imprint } from "~/types/board";
export function meta({ params }: { params: { boardId: string } }) {
  return [
    { title: `Queue Board ${params.boardId} | Demo` },
    { name: "description", content: "Queue-based optimistic UI with Board" },
  ];
}

// Loader: Fetch imprint (board + pool) server-side
interface GetImprintResponse {
  imprint: Imprint;
}

export async function loader({ params }: { params: { boardId: string } }) {
  const { boardId } = params;

  try {
    const response = await graphqlRequest<GetImprintResponse>(
      GET_IMPRINT_QUERY,
      {
        id: boardId,
      },
    );

    return { imprint: response.imprint };
  } catch (error) {
    // biome-ignore lint/suspicious/noConsole: Server-side logging
    console.error("Failed to load imprint:", error);
    throw new Response("Board not found", { status: 404 });
  }
}

/**
 * Action: BFF layer for applying diffs to board
 *
 * Pattern: Client→BFF→API
 * - Receives FormData from useFetcher
 * - Determines which mutation to call based on operation type
 * - Calls GraphQL API directly with batch format
 * - Returns response with problems-based error handling
 */
export async function action({ request }: { request: Request }) {
  const formData = await request.formData();
  const inputJson = formData.get("input");

  if (typeof inputJson !== "string") {
    return new Response(JSON.stringify({
      data: null,
      problems: [{ message: "Invalid input" }]
    }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const batchInput = JSON.parse(inputJson);

  // biome-ignore lint/suspicious/noConsole: Debug logging
  console.log("[BFF Action] Received batch request:", {
    operationType: batchInput.diff?.meta?.operationType,
    version: batchInput.version,
    changesCount: batchInput.diff?.diff?.length,
  });

  // Determine which mutation to use based on operation type
  const operationType = batchInput.diff?.meta?.operationType;

  let mutation: string;
  let mutationName: string;

  if (operationType === "INSERT_SECTION" || operationType === "REMOVE_SECTION") {
    mutation = APPLY_SECTION_CHANGES_MUTATION;
    mutationName = "applySectionChanges";
  } else if (operationType === "INSERT_ROW" || operationType === "REMOVE_ROW") {
    mutation = APPLY_ROW_CHANGES_MUTATION;
    mutationName = "applyRowChanges";
  } else {
    // PLACE_TILE, RESIZE_TILE, REMOVE_TILE, SWAP_TILE
    mutation = APPLY_AREA_CHANGES_MUTATION;
    mutationName = "applyAreaChanges";
  }

  // Call GraphQL API directly with batch format
  const response = await graphqlRequest<any>(
    mutation,
    {
      input: {
        imprintId: batchInput.imprintId,
        version: batchInput.version,
        diff: batchInput.diff,
      },
    },
  );

  const mutationResult = response[mutationName];

  // biome-ignore lint/suspicious/noConsole: Debug logging
  console.log("[BFF Action] GraphQL response:", {
    hasProblems: mutationResult.problems.length > 0,
    boardVersion: mutationResult.data.board.version,
  });

  // Convert new {data, problems} format to legacy {ok, latestImprint} format
  // for backward compatibility with useBoardQueue
  if (mutationResult.problems.length === 0) {
    // Success: no problems
    return {
      ok: true,
      latestImprint: mutationResult.data,
    };
  } else {
    // Conflict: has problems (version mismatch)
    return {
      ok: false,
      latestImprint: mutationResult.problems[0].latestImprint,
      latestHistory: [], // TODO: Include history from backend
    };
  }
}

/**
 * Disable automatic revalidation completely
 *
 * The hook manages all state updates from action responses directly.
 * Even on conflicts, action response contains complete data (latestImprint + latestHistory),
 * so there's no need to revalidate loader - it would create redundant server roundtrip.
 */
export const shouldRevalidate: ShouldRevalidateFunction = () => {
  // Never revalidate - hook manages state from action responses
  return false;
};

export default function QueueBoardPage({
  params,
}: {
  params: { boardId: string };
}) {
  const { boardId } = params;
  const [showConflictToast, setShowConflictToast] = useState(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  const {
    board,
    pool,
    queueLength,
    hasQueuedOperations,
    conflictMessage,
    placeTile,
    resizeTile,
    insertRow,
    removeRow,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useBoard({
    boardId,
    onConflict: (_board, _history) => {
      setShowConflictToast(true);
      // Auto-hide after 5 seconds
      setTimeout(() => setShowConflictToast(false), 5000);
    },
  });

  // Set up drag-and-drop sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px movement required before drag starts
      },
    }),
  );

  // Handle drag start
  function handleDragStart(event: DragStartEvent) {
    setActiveDragId(event.active.id as string);
  }

  // Handle drag end
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveDragId(null);

    // Check if dropped over a valid cell
    if (
      over &&
      over.data.current?.type === "cell" &&
      over.data.current?.isEmpty
    ) {
      const tileId = active.id as string;
      const { x, rowId } = over.data.current;
      placeTile(tileId, { x, rowId });
    }
  }

  // Loader handles loading state, error boundary handles errors
  if (!board) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center">
          <div className="mb-2 font-bold text-2xl text-red-600">
            Board Not Found
          </div>
          <div className="text-gray-600">
            Board with ID "{boardId}" does not exist
          </div>
        </div>
      </div>
    );
  }

  // Get the active tile for drag overlay
  const activeTile = activeDragId
    ? pool.find((t) => t.id === activeDragId)
    : null;

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex h-screen overflow-hidden" suppressHydrationWarning>
        {/* Queue status indicator */}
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
        <ConflictToast
          show={showConflictToast || !!conflictMessage}
          message={conflictMessage || "Board was modified by another user"}
          onDismiss={() => setShowConflictToast(false)}
        />

        {/* Left sidebar: TileExplorer */}
        <TileExplorer tiles={pool} loading={false} />

        {/* Main content: Board */}
        <div className="flex-1 overflow-auto bg-white p-8">
          <Board
            board={board}
            tiles={pool}
            onTileResize={(tileId, newSize) => {
              resizeTile(tileId, {
                width: newSize.width as 1 | 2 | 3,
                height: newSize.height as 1 | 2 | 3,
              });
            }}
            onInsertRow={(afterRowId) => {
              insertRow(afterRowId);
            }}
            onRemoveRow={(rowId) => {
              removeRow(rowId);
            }}
            hasPendingOperations={hasQueuedOperations}
            onUndo={undo}
            onRedo={redo}
            canUndo={canUndo}
            canRedo={canRedo}
          />

          {/* Approach description */}
          <div className="mt-8 rounded-lg bg-blue-50 p-6">
            <h2 className="mb-3 font-bold text-lg text-blue-900">
              Approach 1: Queue-based with useMemo
            </h2>
            <div className="space-y-2 text-blue-800 text-sm">
              <p>
                <strong>Pattern:</strong> Operations are added to a FIFO queue
                and executed sequentially. The optimistic state is computed
                using useMemo by applying all pending diffs to the server state.
              </p>
              <p>
                <strong>Pros:</strong> Simple to reason about, no race
                conditions, guaranteed sequential execution, predictable
                behavior.
              </p>
              <p>
                <strong>Cons:</strong> Cannot parallelize operations, long
                operations block subsequent ones.
              </p>
              <p>
                <strong>Conflict handling:</strong> On version mismatch, the
                entire queue is cleared and the board is reset to server state.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Drag overlay for visual feedback */}
      <DragOverlay>
        {activeTile ? <TileItem tile={activeTile} isDragging={true} /> : null}
      </DragOverlay>
    </DndContext>
  );
}
