/**
 * REMOVE_ROW action logic
 * Shared between client and server
 */

import type { Imprint, Board, Row, TileArea, RowChange } from "../types";
import { sizeToWidthHeight, createTileArea } from "../helpers";

/**
 * Private: Check if UNDO can be reverted
 * Trust the history - always valid
 */
function canRevertCommit(_imprint: Imprint, _change: RowChange): boolean {
  return true;
}

/**
 * Private: Revert REMOVE_ROW (pure application without checks)
 * UNDO for REMOVE means INSERT the row back and restore tiles to their positions
 */
function revertCommit(imprint: Imprint, change: RowChange): Imprint {
  const item = change.diff[0];

  const newRow: Row = {
    id: item.rowId,
    order: item.after!.order,
    createdAt: new Date().toISOString(),
  };

  const updatedRows = imprint.board.rows.map((row) => {
    if (row.order >= newRow.order) {
      return { ...row, order: row.order + 1 };
    }
    return row;
  });

  updatedRows.push(newRow);
  updatedRows.sort((a, b) => a.order - b.order);

  // Create empty cells for the row
  const newCells = [
    { position: { x: 0, rowId: item.rowId }, tileArea: null },
    { position: { x: 1, rowId: item.rowId }, tileArea: null },
    { position: { x: 2, rowId: item.rowId }, tileArea: null },
    { position: { x: 3, rowId: item.rowId }, tileArea: null },
  ];

  let updatedCells = [...imprint.board.cells, ...newCells];
  let updatedPool = imprint.pool;

  // Restore tiles if they were saved (after inversion, original before.tiles is now in after.tiles)
  if (item.after!.tiles && item.after!.tiles.length > 0) {
    for (const tilePos of item.after!.tiles) {
      // Find tile in pool
      const tile = updatedPool.find((t) => t.id === tilePos.tileId);
      if (!tile) {
        // Tile not found in pool, skip (might have been placed elsewhere)
        continue;
      }

      // Create TileArea for restored tile
      const tileArea = createTileArea(
        tile,
        { x: tilePos.x, rowId: item.rowId },
        tilePos.size
      );

      // Calculate occupied cells for multi-cell tiles
      const { width } = sizeToWidthHeight(tilePos.size);

      // Update cells - set tileArea in all occupied cells
      updatedCells = updatedCells.map((cell) => {
        const isOccupied =
          cell.position.rowId === item.rowId &&
          cell.position.x >= tilePos.x &&
          cell.position.x < tilePos.x + width;

        if (isOccupied) {
          return { ...cell, tileArea };
        }
        return cell;
      });

      // Remove from pool
      updatedPool = updatedPool.filter((t) => t.id !== tilePos.tileId);
    }
  }

  return {
    ...imprint,
    board: {
      ...imprint.board,
      rows: updatedRows,
      cells: updatedCells,
    },
    pool: updatedPool,
  };
}

/**
 * Check if REMOVE_ROW change can be committed
 * Validates all preconditions
 */
export function canCommit(imprint: Imprint, change: RowChange): boolean {
  if (change.meta.source === "UNDO") {
    return canRevertCommit(imprint, change);
  }

  const item = change.diff[0];

  // Check if row exists
  const rowExists = imprint.board.rows.some((r) => r.id === item.rowId);
  return rowExists;
}

/**
 * Commit REMOVE_ROW change to imprint
 * Pure transformation - assumes canCommit was called
 * USER: Remove row, add all tiles in row to pool
 */
export function commit(imprint: Imprint, change: RowChange): Imprint {
  if (change.meta.source === "UNDO") {
    return revertCommit(imprint, change);
  }

  const item = change.diff[0];

  // Find all unique tileAreas in the row being removed
  // Use Set to avoid duplicates (same tileArea appears in multiple cells for multi-cell tiles)
  const tileAreasInRow = new Set<TileArea>();
  imprint.board.cells
    .filter((c) => c.position.rowId === item.rowId && c.tileArea)
    .forEach((c) => tileAreasInRow.add(c.tileArea!));

  // Extract pure tiles from tileAreas
  const tilesInRow = Array.from(tileAreasInRow).map((ta) => ta.tile);

  const removedRow = imprint.board.rows.find((r) => r.id === item.rowId)!;
  const removedOrder = removedRow.order;

  const updatedRows = imprint.board.rows
    .filter((r) => r.id !== item.rowId)
    .map((row) => {
      if (row.order > removedOrder) {
        return { ...row, order: row.order - 1 };
      }
      return row;
    })
    .sort((a, b) => a.order - b.order);

  const updatedCells = imprint.board.cells.filter(
    (c) => c.position.rowId !== item.rowId,
  );

  // Add all pure tiles to pool (tiles in tileAreas are already pure)
  const newPool = [...imprint.pool, ...tilesInRow];

  return {
    ...imprint,
    board: {
      ...imprint.board,
      rows: updatedRows,
      cells: updatedCells,
    },
    pool: newPool,
  };
}
