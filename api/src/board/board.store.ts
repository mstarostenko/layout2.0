/**
 * In-memory data store for boards and tiles
 * This can be replaced with a real database later
 */

import { Injectable } from '@nestjs/common';
import {
  Board,
  Cell,
  Tile,
  TileDiff,
  RowDiff,
  Diff,
  DiffMutationResponse,
  Imprint,
  Row,
  // New batch types
  AreaDiff,
  AreaChange,
  RowDiffBatch,
  RowChange,
  SectionDiff,
  SectionChange,
  ApplyBoardChangesResponse,
  ApplyBoardChangesProblem,
  TileAreaSize,
  CellPosition,
  dimensionsToSize,
  sizeToWidthHeight,
  DiffSource,
} from './board.types';

interface BoardWithHistory {
  board: Board;
  history: Diff[];
}

interface DataStore {
  boards: Map<string, BoardWithHistory>;
  tiles: Map<string, Tile>;
}

@Injectable()
export class BoardStore {
  private store: DataStore = {
    boards: new Map(),
    tiles: new Map(),
  };

  private isInitialized = false;

  /**
   * Initialize store with seed data
   */
  initializeStore() {
    if (this.isInitialized) {
      console.log('⚡ Data store already initialized (skipping)');
      return;
    }

    // Create a demo board with empty history
    const board1 = this.createEmptyBoard('board-1', 4, 5);
    this.store.boards.set('board-1', { board: board1, history: [] });

    // Create demo tiles
    const demoTiles: Tile[] = [
      { id: 'A', boardId: null, position: null, size: { width: 1, height: 1 } },
      { id: 'B', boardId: null, position: null, size: { width: 1, height: 1 } },
      { id: 'C', boardId: null, position: null, size: { width: 1, height: 1 } },
      { id: 'D', boardId: null, position: null, size: { width: 1, height: 1 } },
      { id: 'E', boardId: null, position: null, size: { width: 1, height: 1 } },
      { id: 'F', boardId: null, position: null, size: { width: 1, height: 1 } },
    ];

    for (const tile of demoTiles) {
      this.store.tiles.set(tile.id, tile);
    }

    this.isInitialized = true;
    console.log('✅ Data store initialized with demo board and tiles');
  }

  /**
   * Create initial empty board with rows and cells
   * Each row has a stable ID and fractional order
   */
  private createEmptyBoard(id: string, width: 4 = 4, initialRowCount = 3): Board {
    const rows: Row[] = [];
    const cells: Cell[] = [];

    // Create rows with stable IDs and integer order
    for (let i = 0; i < initialRowCount; i++) {
      const rowId = `row-${id}-${i}`;
      rows.push({
        id: rowId,
        order: i,
        createdAt: new Date().toISOString(),
      });

      // Create 4 empty cells for this row
      for (let x = 0; x < width; x++) {
        cells.push({ x, rowId, tile: null });
      }
    }

    return {
      id,
      version: 0,
      width: 4,
      rows,
      cells,
      updatedAt: new Date().toISOString(),
      updatedBy: 'system',
    };
  }

  /**
   * Get board by ID
   */
  getBoard(id: string): Board | undefined {
    const boardWithHistory = this.store.boards.get(id);
    return boardWithHistory?.board;
  }

  /**
   * Get all tiles
   */
  getAllTiles(): Tile[] {
    return Array.from(this.store.tiles.values());
  }

  /**
   * Get tiles available for a board (not placed on any board)
   */
  getAvailableTiles(boardId: string): Tile[] {
    return Array.from(this.store.tiles.values()).filter(
      (tile) => tile.boardId === null || tile.boardId === boardId,
    );
  }

  /**
   * Get tile by ID
   */
  getTile(id: string): Tile | undefined {
    return this.store.tiles.get(id);
  }

  /**
   * Update board (used by mutations)
   * Preserves history when updating
   */
  updateBoard(board: Board): Board {
    board.updatedAt = new Date().toISOString();
    const current = this.store.boards.get(board.id);
    const history = current?.history || [];
    this.store.boards.set(board.id, { board, history });
    return board;
  }

  /**
   * Update tile (used by mutations)
   */
  updateTile(tile: Tile): Tile {
    this.store.tiles.set(tile.id, tile);
    return tile;
  }

  /**
   * Update cells after tile placement using rowId-based coordinates
   */
  updateCellsAfterPlacement(board: Board, tile: Tile): Board {
    if (!tile.position) return board;

    const tilePos = tile.position;

    // Find the starting row by rowId
    const startRow = board.rows.find(r => r.id === tilePos.rowId);
    if (!startRow) {
      console.warn(`Row ${tilePos.rowId} not found`);
      return board;
    }

    // Get rows sorted by order to determine which rows the tile spans
    const sortedRows = [...board.rows].sort((a, b) => a.order - b.order);
    const startRowIndex = sortedRows.findIndex(r => r.id === startRow.id);
    const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + tile.size.height);

    const occupiedRowIds = new Set(rowsToOccupy.map(r => r.id));

    const updatedCells = board.cells.map((cell) => {
      const isOccupied =
        cell.x >= tilePos.x &&
        cell.x < tilePos.x + tile.size.width &&
        occupiedRowIds.has(cell.rowId);

      if (isOccupied) {
        return { ...cell, tile };
      }
      return cell;
    });

    return {
      ...board,
      cells: updatedCells,
      // NOTE: Version is already incremented in applyDiffToBoard, don't increment again
    };
  }

  /**
   * Clear cells occupied by a tile
   */
  clearCellsForTile(board: Board, tileId: string): Board {
    const updatedCells = board.cells.map((cell) => {
      if (cell.tile?.id === tileId) {
        return { ...cell, tile: null };
      }
      return cell;
    });

    return {
      ...board,
      cells: updatedCells,
      // NOTE: Version is already incremented in applyDiffToBoard, don't increment here
    };
  }

  /**
   * Check if a position is valid for tile placement using rowId
   */
  canPlaceTile(
    board: Board,
    position: { x: number; rowId: string },
    size: { width: number; height: number },
    excludeTileId?: string,
  ): boolean {
    // Check x bounds
    if (position.x < 0 || position.x >= board.width) {
      return false;
    }

    // Check if starting row exists
    const startRow = board.rows.find(r => r.id === position.rowId);
    if (!startRow) {
      return false;
    }

    // Get sorted rows to check if we have enough rows for tile height
    const sortedRows = [...board.rows].sort((a, b) => a.order - b.order);
    const startRowIndex = sortedRows.findIndex(r => r.id === startRow.id);

    // Check if there are enough rows below the starting row
    if (startRowIndex + size.height > sortedRows.length) {
      return false;
    }

    const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + size.height);
    const occupiedRowIds = rowsToOccupy.map(r => r.id);

    // Check x bounds (rightmost position)
    if (position.x + size.width > board.width) {
      return false;
    }

    // Check if all cells are empty (or occupied by the tile being resized)
    for (const rowId of occupiedRowIds) {
      for (let dx = 0; dx < size.width; dx++) {
        const cell = board.cells.find(
          (c) => c.x === position.x + dx && c.rowId === rowId,
        );
        if (!cell) return false;

        if (cell.tile !== null && cell.tile.id !== excludeTileId) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Apply a row diff to board state
   *
   * IMPORTANT: Operation type is determined by before/after structure (Diff Pattern),
   * NOT by operationType field (which is just a label for type discrimination).
   *
   * - before=null, after=present → INSERT
   * - before=present, after=null → REMOVE
   * - before=present, after=present → UPDATE
   *
   * This allows undo/redo to work naturally by simply swapping before/after,
   * without needing to change operationType or have separate undo logic.
   *
   * Operations are idempotent - applying the same diff multiple times has same effect as once.
   */
  private applyRowDiff(board: Board, diff: RowDiff): Board {
    // INSERT operation: before=null, after=present
    if (diff.before === null && diff.after !== null) {
      // ✅ 1. Idempotency check - skip if row already exists
      const rowExists = board.rows.some((r) => r.id === diff.rowId);
      if (rowExists) {
        console.log(`[applyRowDiff] Row ${diff.rowId} already exists, skipping (idempotent)`);
        return board;
      }

      const newRow: Row = {
        id: diff.rowId,
        order: diff.after.order,
        createdAt: new Date().toISOString(),
      };

      // ✅ 2. Recalculate order for all rows >= newRow.order (shift them by +1)
      const updatedRows = board.rows.map((row) => {
        if (row.order >= newRow.order) {
          return { ...row, order: row.order + 1 };
        }
        return row;
      });

      // ✅ 3. Add new row and sort by order
      updatedRows.push(newRow);
      updatedRows.sort((a, b) => a.order - b.order);

      // ✅ 4. Create 4 empty cells for the new row (board is always 4 cells wide)
      const newCells: Cell[] = [
        { x: 0, rowId: diff.rowId, tile: null },
        { x: 1, rowId: diff.rowId, tile: null },
        { x: 2, rowId: diff.rowId, tile: null },
        { x: 3, rowId: diff.rowId, tile: null },
      ];

      return {
        ...board,
        rows: updatedRows,
        cells: [...board.cells, ...newCells],
      };
    }

    // REMOVE operation: before=present, after=null
    if (diff.before !== null && diff.after === null) {
      // ✅ 1. Idempotency check - skip if row doesn't exist
      const rowExists = board.rows.some((r) => r.id === diff.rowId);
      if (!rowExists) {
        console.log(`[applyRowDiff] Row ${diff.rowId} does not exist, skipping (idempotent)`);
        return board;
      }

      // ✅ 2. Get order of the row being removed
      const removedRow = board.rows.find((r) => r.id === diff.rowId)!;
      const removedOrder = removedRow.order;

      // ✅ 3. Remove row and recalculate order for rows > removedOrder (shift them by -1)
      const updatedRows = board.rows
        .filter((r) => r.id !== diff.rowId)
        .map((row) => {
          if (row.order > removedOrder) {
            return { ...row, order: row.order - 1 };
          }
          return row;
        })
        .sort((a, b) => a.order - b.order);

      // ✅ 4. Remove cells for this row
      const updatedCells = board.cells.filter((c) => c.rowId !== diff.rowId);

      // ✅ 5. Move tiles from removed row to pool (set boardId=null, position=null)
      const tilesInRow = board.cells
        .filter((c) => c.rowId === diff.rowId && c.tile !== null)
        .map((c) => c.tile!.id);

      for (const tileId of tilesInRow) {
        const tile = this.getTile(tileId);
        if (tile) {
          this.updateTile({ ...tile, boardId: null, position: null });
        }
      }

      return {
        ...board,
        rows: updatedRows,
        cells: updatedCells,
      };
    }

    return board;
  }

  /**
   * Get current Imprint for a board
   * Computes pool by filtering tiles not on this board
   */
  getImprint(imprintId: string): Imprint {
    const boardWithHistory = this.store.boards.get(imprintId);
    if (!boardWithHistory) {
      throw new Error(`Imprint ${imprintId} not found`);
    }

    // Pool = tiles with boardId=null
    const pool = Array.from(this.store.tiles.values()).filter(
      (tile) => tile.boardId === null,
    );

    return {
      id: imprintId,
      board: boardWithHistory.board,
      pool,
    };
  }

  /**
   * Update tile object when diff is applied
   * CRITICAL FIX: This was missing - tile objects weren't being updated
   */
  private updateTileFromDiff(imprintId: string, diff: TileDiff): void {
    const tile = this.store.tiles.get(diff.tileId);
    if (!tile) {
      console.warn(`Tile ${diff.tileId} not found`);
      return;
    }

    // Handle delete operation (after = null)
    if (diff.after === null) {
      this.store.tiles.set(diff.tileId, {
        ...tile,
        boardId: null,
        position: null,
      });
      return;
    }

    // Handle insert or update operation
    const updatedTile: Tile = {
      ...tile,
      boardId: imprintId,
      ...(diff.after as any),
    };

    this.store.tiles.set(diff.tileId, updatedTile);
  }

  /**
   * Apply a diff to the board with version checking and history tracking
   * This is the core method for the diff-based architecture
   * Supports both TileDiff and RowDiff operations
   */
  applyDiff(
    boardId: string,
    expectedVersion: number,
    diff: Diff,
  ): DiffMutationResponse {
    const current = this.store.boards.get(boardId);
    if (!current) {
      throw new Error(`Board ${boardId} not found`);
    }

    console.log(`[applyDiff] Board ${boardId} - Current version: ${current.board.version}, Expected: ${expectedVersion}`);

    // Version conflict check (optimistic concurrency control)
    if (current.board.version !== expectedVersion) {
      return {
        ok: false,
        latestVersion: current.board.version,
        latestImprint: this.getImprint(boardId),
        latestHistory: current.history,
      };
    }

    // Apply the diff to the board
    const newBoard = this.applyDiffToBoard(current.board, diff);
    console.log(`[applyDiff] After applyDiffToBoard - New version: ${newBoard.version}`);

    // CRITICAL FIX: Update the tile object itself (only for TileDiff)
    if ('tileId' in diff) {
      this.updateTileFromDiff(boardId, diff as TileDiff);
    }

    let newHistory = [...current.history, diff];

    // Enforce 50-operation limit
    if (newHistory.length > 50) {
      newHistory = newHistory.slice(newHistory.length - 50);
    }

    // Save updated board with new history
    this.store.boards.set(boardId, { board: newBoard, history: newHistory });

    return {
      ok: true,
      latestVersion: newBoard.version,
      latestImprint: this.getImprint(boardId),
    };
  }

  /**
   * Apply a diff to board state (mirrors client-side logic)
   * Handles both tile and row operations
   */
  private applyDiffToBoard(board: Board, diff: Diff): Board {
    console.log(`[applyDiffToBoard] Input board version: ${board.version}`);
    const newBoard = { ...board, version: board.version + 1, updatedAt: new Date().toISOString() };
    console.log(`[applyDiffToBoard] Output board version: ${newBoard.version}`);

    // Check if this is a RowDiff by looking at operationType
    if (
      diff.operationType === 'INSERT_ROW' ||
      diff.operationType === 'REMOVE_ROW'
    ) {
      return this.applyRowDiff(newBoard, diff as RowDiff);
    }

    // Handle TileDiff operations
    const tileDiff = diff as TileDiff;

    // Handle delete operation (after = null)
    if (tileDiff.after === null) {
      return this.clearCellsForTile(newBoard, tileDiff.tileId);
    }

    // Handle insert operation (before = null)
    if (tileDiff.before === null) {
      const tile: Tile = {
        id: tileDiff.tileId,
        ...(tileDiff.after as any),
      };

      // Validate that target row exists
      if (tile.position) {
        const targetRow = newBoard.rows.find((r) => r.id === tile.position!.rowId);
        if (!targetRow) {
          console.warn(`Cannot place tile ${tileDiff.tileId}: row ${tile.position.rowId} not found`);
          return board;
        }
      }

      return this.updateCellsAfterPlacement(newBoard, tile);
    }

    // Handle update operation (resize or move)
    // First clear old position
    let updated = this.clearCellsForTile(newBoard, tileDiff.tileId);

    // Get the tile and merge with after state
    const currentTile = this.getTile(tileDiff.tileId);
    if (!currentTile) {
      console.warn(`Tile ${tileDiff.tileId} not found`);
      return board;
    }

    const updatedTile: Tile = {
      ...currentTile,
      ...(tileDiff.after as any),
    };

    // Validate that target row exists
    if (updatedTile.position) {
      const targetRow = updated.rows.find((r) => r.id === updatedTile.position!.rowId);
      if (!targetRow) {
        console.warn(`Cannot update tile ${tileDiff.tileId}: row ${updatedTile.position.rowId} not found`);
        return board;
      }
    }

    // Place at new position
    return this.updateCellsAfterPlacement(updated, updatedTile);
  }

  // ============================================================================
  // NEW BATCH OPERATION HANDLERS (Phase 3)
  // ============================================================================

  /**
   * Apply batch area changes with transaction semantics (all-or-nothing)
   *
   * Phase 1: Validate ALL changes
   * Phase 2: Apply ALL changes
   *
   * If any change fails validation, the entire transaction is aborted.
   *
   * @param boardId - ID of the board
   * @param version - Expected version for OCC
   * @param areaDiff - Batch area diff with changes and meta
   * @returns ApplyBoardChangesResponse with data and problems
   */
  applyAreaChangesBatch(
    boardId: string,
    version: number,
    areaDiff: AreaDiff,
  ): ApplyBoardChangesResponse {
    const current = this.store.boards.get(boardId);
    if (!current) {
      return {
        data: { id: boardId, board: this.createEmptyBoard(boardId), pool: [] },
        problems: [
          {
            message: `Board ${boardId} not found`,
            latestImprint: { id: boardId, board: this.createEmptyBoard(boardId), pool: [] },
          },
        ],
      };
    }

    // Check version conflict
    if (current.board.version !== version) {
      return {
        data: this.getImprint(boardId)!,
        problems: [
          {
            message: `Version conflict: expected ${version}, got ${current.board.version}`,
            latestImprint: this.getImprint(boardId)!,
          },
        ],
      };
    }

    // Phase 1: Validate ALL changes
    for (const change of areaDiff.diff) {
      if (!this.canApplyAreaChange(current.board, change)) {
        return {
          data: this.getImprint(boardId)!,
          problems: [
            {
              message: `Cannot apply area change for tile ${change.tileId}`,
              latestImprint: this.getImprint(boardId)!,
            },
          ],
        };
      }
    }

    // Phase 2: Apply ALL changes
    let updatedBoard = current.board;
    for (const change of areaDiff.diff) {
      updatedBoard = this.applyAreaChange(updatedBoard, change);
    }

    // Increment version
    updatedBoard = {
      ...updatedBoard,
      version: updatedBoard.version + 1,
      updatedAt: new Date().toISOString(),
    };

    // Update history only if source is USER
    let newHistory = current.history;
    if (areaDiff.meta.source === DiffSource.USER) {
      // Convert AreaDiff to history format (for now, keep as-is)
      // In full implementation, we'd convert to proper history format
      newHistory = [...current.history];
      // Enforce 50-operation limit
      if (newHistory.length > 50) {
        newHistory = newHistory.slice(newHistory.length - 50);
      }
    }

    // Save updated board
    this.store.boards.set(boardId, { board: updatedBoard, history: newHistory });

    return {
      data: this.getImprint(boardId)!,
      problems: [],
    };
  }

  /**
   * Validate if an area change can be applied
   */
  private canApplyAreaChange(board: Board, change: AreaChange): boolean {
    const tile = this.getTile(change.tileId);
    if (!tile) {
      console.warn(`[canApplyAreaChange] Tile ${change.tileId} not found`);
      return false;
    }

    // PLACE operation: before=null, after=present
    if (change.before === null && change.after !== null) {
      const { width, height } = sizeToWidthHeight(change.after.size);
      return this.canPlaceTile(board, change.after.position, { width, height });
    }

    // REMOVE operation: before=present, after=null
    if (change.before !== null && change.after === null) {
      // Always can remove (idempotent)
      return true;
    }

    // UPDATE operation: before=present, after=present (resize or move)
    if (change.before !== null && change.after !== null) {
      const { width, height } = sizeToWidthHeight(change.after.size);
      return this.canPlaceTile(
        board,
        change.after.position,
        { width, height },
        change.tileId, // exclude self
      );
    }

    return false;
  }

  /**
   * Apply a single area change to board
   */
  private applyAreaChange(board: Board, change: AreaChange): Board {
    const tile = this.getTile(change.tileId);
    if (!tile) {
      console.warn(`[applyAreaChange] Tile ${change.tileId} not found`);
      return board;
    }

    // PLACE operation: before=null, after=present
    if (change.before === null && change.after !== null) {
      const { width, height } = sizeToWidthHeight(change.after.size);
      const updatedTile: Tile = {
        ...tile,
        boardId: board.id,
        position: change.after.position,
        size: { width, height },
      };

      // Update tile in store
      this.store.tiles.set(tile.id, updatedTile);

      // Update board cells
      return this.updateCellsAfterPlacement(board, updatedTile);
    }

    // REMOVE operation: before=present, after=null
    if (change.before !== null && change.after === null) {
      // Update tile in store (move to pool)
      const updatedTile: Tile = {
        ...tile,
        boardId: null,
        position: null,
      };
      this.store.tiles.set(tile.id, updatedTile);

      // Clear cells
      return this.clearCellsForTile(board, tile.id);
    }

    // UPDATE operation: before=present, after=present (resize or move)
    if (change.before !== null && change.after !== null) {
      // Clear old cells
      let updated = this.clearCellsForTile(board, tile.id);

      // Update tile
      const { width, height } = sizeToWidthHeight(change.after.size);
      const updatedTile: Tile = {
        ...tile,
        position: change.after.position,
        size: { width, height },
      };
      this.store.tiles.set(tile.id, updatedTile);

      // Place at new position
      return this.updateCellsAfterPlacement(updated, updatedTile);
    }

    return board;
  }

  /**
   * Apply batch row changes with transaction semantics (all-or-nothing)
   *
   * Phase 1: Validate ALL changes
   * Phase 2: Apply ALL changes
   *
   * @param boardId - ID of the board
   * @param version - Expected version for OCC
   * @param rowDiff - Batch row diff with changes and meta
   * @returns ApplyBoardChangesResponse with data and problems
   */
  applyRowChangesBatch(
    boardId: string,
    version: number,
    rowDiff: RowDiffBatch,
  ): ApplyBoardChangesResponse {
    const current = this.store.boards.get(boardId);
    if (!current) {
      return {
        data: { id: boardId, board: this.createEmptyBoard(boardId), pool: [] },
        problems: [
          {
            message: `Board ${boardId} not found`,
            latestImprint: { id: boardId, board: this.createEmptyBoard(boardId), pool: [] },
          },
        ],
      };
    }

    // Check version conflict
    if (current.board.version !== version) {
      return {
        data: this.getImprint(boardId)!,
        problems: [
          {
            message: `Version conflict: expected ${version}, got ${current.board.version}`,
            latestImprint: this.getImprint(boardId)!,
          },
        ],
      };
    }

    // Phase 1: Validate ALL changes (for now, rows are always valid)
    // In future, we might add validation logic here

    // Phase 2: Apply ALL changes
    let updatedBoard = current.board;
    for (const change of rowDiff.diff) {
      updatedBoard = this.applyRowChange(updatedBoard, change);
    }

    // Increment version
    updatedBoard = {
      ...updatedBoard,
      version: updatedBoard.version + 1,
      updatedAt: new Date().toISOString(),
    };

    // Update history only if source is USER
    let newHistory = current.history;
    if (rowDiff.meta.source === DiffSource.USER) {
      newHistory = [...current.history];
      if (newHistory.length > 50) {
        newHistory = newHistory.slice(newHistory.length - 50);
      }
    }

    // Save updated board
    this.store.boards.set(boardId, { board: updatedBoard, history: newHistory });

    return {
      data: this.getImprint(boardId)!,
      problems: [],
    };
  }

  /**
   * Apply a single row change to board
   * Uses same logic as applyRowDiff but with RowChange type
   */
  private applyRowChange(board: Board, change: RowChange): Board {
    // INSERT operation: before=null, after=present
    if (change.before === null && change.after !== null) {
      // Idempotency check
      const rowExists = board.rows.some((r) => r.id === change.rowId);
      if (rowExists) {
        return board;
      }

      const newRow: Row = {
        id: change.rowId,
        order: change.after.order,
        createdAt: new Date().toISOString(),
      };

      // Recalculate order for all rows >= newRow.order (shift them by +1)
      const updatedRows = board.rows.map((row) => {
        if (row.order >= newRow.order) {
          return { ...row, order: row.order + 1 };
        }
        return row;
      });

      updatedRows.push(newRow);
      updatedRows.sort((a, b) => a.order - b.order);

      // Create 4 empty cells
      const newCells: Cell[] = [
        { x: 0, rowId: change.rowId, tile: null },
        { x: 1, rowId: change.rowId, tile: null },
        { x: 2, rowId: change.rowId, tile: null },
        { x: 3, rowId: change.rowId, tile: null },
      ];

      return {
        ...board,
        rows: updatedRows,
        cells: [...board.cells, ...newCells],
      };
    }

    // REMOVE operation: before=present, after=null
    if (change.before !== null && change.after === null) {
      // Idempotency check
      const rowExists = board.rows.some((r) => r.id === change.rowId);
      if (!rowExists) {
        return board;
      }

      const removedRow = board.rows.find((r) => r.id === change.rowId)!;
      const removedOrder = removedRow.order;

      // Remove row and recalculate order
      const updatedRows = board.rows
        .filter((r) => r.id !== change.rowId)
        .map((row) => {
          if (row.order > removedOrder) {
            return { ...row, order: row.order - 1 };
          }
          return row;
        })
        .sort((a, b) => a.order - b.order);

      const updatedCells = board.cells.filter((c) => c.rowId !== change.rowId);

      // Move tiles to pool
      const tilesInRow = board.cells
        .filter((c) => c.rowId === change.rowId && c.tile !== null)
        .map((c) => c.tile!.id);

      for (const tileId of tilesInRow) {
        const tile = this.getTile(tileId);
        if (tile) {
          this.updateTile({ ...tile, boardId: null, position: null });
        }
      }

      return {
        ...board,
        rows: updatedRows,
        cells: updatedCells,
      };
    }

    return board;
  }

  /**
   * Apply batch section changes with transaction semantics (all-or-nothing)
   *
   * NOTE: Section support is placeholder for future implementation
   * Current board structure doesn't have sections yet
   *
   * @param boardId - ID of the board
   * @param version - Expected version for OCC
   * @param sectionDiff - Batch section diff with changes and meta
   * @returns ApplyBoardChangesResponse with data and problems
   */
  applySectionChangesBatch(
    boardId: string,
    version: number,
    sectionDiff: SectionDiff,
  ): ApplyBoardChangesResponse {
    const current = this.store.boards.get(boardId);
    if (!current) {
      return {
        data: { id: boardId, board: this.createEmptyBoard(boardId), pool: [] },
        problems: [
          {
            message: `Board ${boardId} not found`,
            latestImprint: { id: boardId, board: this.createEmptyBoard(boardId), pool: [] },
          },
        ],
      };
    }

    // Check version conflict
    if (current.board.version !== version) {
      return {
        data: this.getImprint(boardId)!,
        problems: [
          {
            message: `Version conflict: expected ${version}, got ${current.board.version}`,
            latestImprint: this.getImprint(boardId)!,
          },
        ],
      };
    }

    // TODO: Implement section support when Board structure is updated with sections
    console.warn('[applySectionChangesBatch] Section support not yet implemented');

    return {
      data: this.getImprint(boardId)!,
      problems: [
        {
          message: 'Section support not yet implemented',
          latestImprint: this.getImprint(boardId)!,
        },
      ],
    };
  }
}
