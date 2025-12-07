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
import { Board } from "~/components/board/Board";
import { TileExplorer } from "~/components/board/TileExplorer";
import { TileItem } from "~/components/board/TileItem";
import { ConflictToast } from "~/components/shared/ConflictToast";
import { APPLY_DIFF_MUTATION, GET_IMPRINT_QUERY } from "~/graphql/queries";
import { useBoardQueue } from "~/hooks/useBoardQueue";
import { graphqlRequest } from "~/server/graphql";
import type { Imprint } from "~/types/board";
import type { ApplyDiffInput, ApplyDiffResponse } from "~/types/diff";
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
 * GraphQL mutation response wrapper
 */
interface ApplyDiffMutationResponse {
  applyDiff: ApplyDiffResponse;
}

/**
 * Action: BFF layer for applying diffs to board
 *
 * Pattern: Client→BFF→API
 * - Receives FormData from useFetcher
 * - Validates input
 * - Calls GraphQL API directly
 * - Returns response with conflict handling
 */
export async function action({ request }: { request: Request }) {
  const formData = await request.formData();
  const inputJson = formData.get("input");

  if (typeof inputJson !== "string") {
    return new Response(JSON.stringify({ ok: false, error: "Invalid input" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const batchInput = JSON.parse(inputJson);

  // biome-ignore lint/suspicious/noConsole: Debug logging
  console.log("[BFF Action] Received batch request:", {
    diffType: batchInput.diff?.meta?.operationType,
    version: batchInput.version,
    changesCount: batchInput.diff?.diff?.length,
  });

  // Convert batch format to legacy format for GraphQL API
  // TODO: Update GraphQL API to support batch operations natively
  const graphqlInput: {
    imprintId: string;
    version: number;
    tileDiff?: any;
    rowDiff?: any;
  } = {
    imprintId: batchInput.imprintId,
    version: batchInput.version,
  };

  // Helper to convert TileAreaSize enum to Dimensions object
  const convertSize = (areaSize: string) => {
    const match = areaSize.match(/w(\d)h(\d)/);
    if (!match) return null;
    return {
      width: Number.parseInt(match[1]),
      height: Number.parseInt(match[2]),
    };
  };

  // Extract first change from batch and convert to legacy format
  if (batchInput.diff?.meta) {
    const { meta, diff } = batchInput.diff;

    if (meta.operationType === "INSERT_ROW" || meta.operationType === "REMOVE_ROW") {
      // Convert RowDiffBatch to legacy RowDiff
      const firstChange = diff[0];
      graphqlInput.rowDiff = {
        rowId: firstChange.rowId,
        before: firstChange.before,
        after: firstChange.after,
        operationType: meta.operationType,
      };
    } else {
      // Convert AreaDiff to legacy TileDiff
      const firstChange = diff[0];

      // Convert before state (if present)
      const before = firstChange.before ? {
        boardId: batchInput.imprintId,
        position: firstChange.before.position,
        size: convertSize(firstChange.before.size),
      } : null;

      // Convert after state (if present)
      const after = firstChange.after ? {
        boardId: batchInput.imprintId,
        position: firstChange.after.position,
        size: convertSize(firstChange.after.size),
      } : null;

      graphqlInput.tileDiff = {
        tileId: firstChange.tileId,
        before,
        after,
        operationType: meta.operationType,
      };
    }
  }

  // Call GraphQL API directly (no intermediate API layer)
  const response = await graphqlRequest<ApplyDiffMutationResponse>(
    APPLY_DIFF_MUTATION,
    {
      input: graphqlInput,
    },
  );

  // biome-ignore lint/suspicious/noConsole: Debug logging
  console.log("[BFF Action] GraphQL response:", {
    ok: response.applyDiff.ok,
    latestVersion: response.applyDiff.latestVersion,
    imprintVersion: response.applyDiff.latestImprint?.board.version,
  });

  return response.applyDiff;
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
  } = useBoardQueue({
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
