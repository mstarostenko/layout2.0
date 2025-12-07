/**
 * In-memory data store for boards and tiles
 * This can be replaced with a real database later
 */

import { Injectable } from '@nestjs/common';
import {
  Board,
  Cell,
  Tile,
  Imprint,
  Row,
  // New batch types (renamed for consistency)
  AreaChange,
  AreaChangeItem,
  RowChange,
  RowChangeItem,
  SectionChange,
  SectionChangeItem,
  ApplyBoardChangesResponse,
  ApplyBoardChangesProblem,
  TileAreaSize,
  CellPosition,
  dimensionsToSize,
  sizeToWidthHeight,
  DiffSource,
  BoardChange,
} from './board.types';

interface BoardWithHistory {
  board: Board;
  history: BoardChange[];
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

    // Create demo tiles with TileAreaSize enum strings
    const demoTiles: Tile[] = [
      { id: 'A', boardId: null, position: null, size: TileAreaSize.w1h1 },
      { id: 'B', boardId: null, position: null, size: TileAreaSize.w1h1 },
      { id: 'C', boardId: null, position: null, size: TileAreaSize.w1h1 },
      { id: 'D', boardId: null, position: null, size: TileAreaSize.w1h1 },
      { id: 'E', boardId: null, position: null, size: TileAreaSize.w1h1 },
      { id: 'F', boardId: null, position: null, size: TileAreaSize.w1h1 },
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
      history: [],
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

    // Convert TileAreaSize to dimensions for calculations
    const { width, height } = sizeToWidthHeight(tile.size);

    // Get rows sorted by order to determine which rows the tile spans
    const sortedRows = [...board.rows].sort((a, b) => a.order - b.order);
    const startRowIndex = sortedRows.findIndex(r => r.id === startRow.id);
    const rowsToOccupy = sortedRows.slice(startRowIndex, startRowIndex + height);

    const occupiedRowIds = new Set(rowsToOccupy.map(r => r.id));

    const updatedCells = board.cells.map((cell) => {
      const isOccupied =
        cell.x >= tilePos.x &&
        cell.x < tilePos.x + width &&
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
   * @param areaChange - Batch area change with changes and meta
   * @returns ApplyBoardChangesResponse with data and problems
   */
  applyAreaChangesBatch(
    boardId: string,
    version: number,
    areaChange: AreaChange,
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
    for (const changeItem of areaChange.diff) {
      if (!this.canApplyAreaChange(current.board, changeItem)) {
        return {
          data: this.getImprint(boardId)!,
          problems: [
            {
              message: `Cannot apply area change for tile ${changeItem.tileId}`,
              latestImprint: this.getImprint(boardId)!,
            },
          ],
        };
      }
    }

    // Phase 2: Apply ALL changes
    let updatedBoard = current.board;
    for (const changeItem of areaChange.diff) {
      updatedBoard = this.applyAreaChange(updatedBoard, changeItem);
    }

    // Increment version
    updatedBoard = {
      ...updatedBoard,
      version: updatedBoard.version + 1,
      updatedAt: new Date().toISOString(),
    };

    // Update history only if source is USER
    let newHistory = current.history;
    if (areaChange.meta.source === DiffSource.USER) {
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
  private canApplyAreaChange(board: Board, changeItem: AreaChangeItem): boolean {
    const tile = this.getTile(changeItem.tileId);
    if (!tile) {
      console.warn(`[canApplyAreaChange] Tile ${changeItem.tileId} not found`);
      return false;
    }

    // PLACE operation: before=null, after=present
    if (changeItem.before === null && changeItem.after !== null) {
      const { width, height } = sizeToWidthHeight(changeItem.after.size);
      return this.canPlaceTile(board, changeItem.after.position, { width, height });
    }

    // REMOVE operation: before=present, after=null
    if (changeItem.before !== null && changeItem.after === null) {
      // Always can remove (idempotent)
      return true;
    }

    // UPDATE operation: before=present, after=present (resize or move)
    if (changeItem.before !== null && changeItem.after !== null) {
      const { width, height } = sizeToWidthHeight(changeItem.after.size);
      return this.canPlaceTile(
        board,
        changeItem.after.position,
        { width, height },
        changeItem.tileId, // exclude self
      );
    }

    return false;
  }

  /**
   * Apply a single area change to board
   */
  private applyAreaChange(board: Board, changeItem: AreaChangeItem): Board {
    const tile = this.getTile(changeItem.tileId);
    if (!tile) {
      console.warn(`[applyAreaChange] Tile ${changeItem.tileId} not found`);
      return board;
    }

    // PLACE operation: before=null, after=present
    if (changeItem.before === null && changeItem.after !== null) {
      const updatedTile: Tile = {
        ...tile,
        boardId: board.id,
        position: changeItem.after.position,
        size: changeItem.after.size,  // Keep as TileAreaSize enum
      };

      // Update tile in store
      this.store.tiles.set(tile.id, updatedTile);

      // Update board cells
      return this.updateCellsAfterPlacement(board, updatedTile);
    }

    // REMOVE operation: before=present, after=null
    if (changeItem.before !== null && changeItem.after === null) {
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
    if (changeItem.before !== null && changeItem.after !== null) {
      // Clear old cells
      let updated = this.clearCellsForTile(board, tile.id);

      // Update tile - keep size as TileAreaSize enum
      const updatedTile: Tile = {
        ...tile,
        position: changeItem.after.position,
        size: changeItem.after.size,  // Keep as TileAreaSize enum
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
   * @param rowChange - Batch row change with changes and meta
   * @returns ApplyBoardChangesResponse with data and problems
   */
  applyRowChangesBatch(
    boardId: string,
    version: number,
    rowChange: RowChange,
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
    for (const changeItem of rowChange.diff) {
      updatedBoard = this.applyRowChange(updatedBoard, changeItem);
    }

    // Increment version
    updatedBoard = {
      ...updatedBoard,
      version: updatedBoard.version + 1,
      updatedAt: new Date().toISOString(),
    };

    // Update history only if source is USER
    let newHistory = current.history;
    if (rowChange.meta.source === DiffSource.USER) {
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
   * Uses same logic as applyRowDiff but with RowChangeItem type
   */
  private applyRowChange(board: Board, changeItem: RowChangeItem): Board {
    // INSERT operation: before=null, after=present
    if (changeItem.before === null && changeItem.after !== null) {
      // Idempotency check
      const rowExists = board.rows.some((r) => r.id === changeItem.rowId);
      if (rowExists) {
        return board;
      }

      const newRow: Row = {
        id: changeItem.rowId,
        order: changeItem.after.order,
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
        { x: 0, rowId: changeItem.rowId, tile: null },
        { x: 1, rowId: changeItem.rowId, tile: null },
        { x: 2, rowId: changeItem.rowId, tile: null },
        { x: 3, rowId: changeItem.rowId, tile: null },
      ];

      return {
        ...board,
        rows: updatedRows,
        cells: [...board.cells, ...newCells],
      };
    }

    // REMOVE operation: before=present, after=null
    if (changeItem.before !== null && changeItem.after === null) {
      // Idempotency check
      const rowExists = board.rows.some((r) => r.id === changeItem.rowId);
      if (!rowExists) {
        return board;
      }

      const removedRow = board.rows.find((r) => r.id === changeItem.rowId)!;
      const removedOrder = removedRow.order;

      // Remove row and recalculate order
      const updatedRows = board.rows
        .filter((r) => r.id !== changeItem.rowId)
        .map((row) => {
          if (row.order > removedOrder) {
            return { ...row, order: row.order - 1 };
          }
          return row;
        })
        .sort((a, b) => a.order - b.order);

      const updatedCells = board.cells.filter((c) => c.rowId !== changeItem.rowId);

      // Move tiles to pool
      const tilesInRow = board.cells
        .filter((c) => c.rowId === changeItem.rowId && c.tile !== null)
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
   * @param sectionChange - Batch section change with changes and meta
   * @returns ApplyBoardChangesResponse with data and problems
   */
  applySectionChangesBatch(
    boardId: string,
    version: number,
    sectionChange: SectionChange,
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
