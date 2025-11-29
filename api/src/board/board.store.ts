/**
 * In-memory data store for boards and tiles
 * This can be replaced with a real database later
 */

import { Injectable } from '@nestjs/common';
import { Board, Cell, Tile, TileDiff, DiffMutationResponse, Imprint } from './board.types';

interface BoardWithHistory {
  board: Board;
  history: TileDiff[];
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
   * Create initial empty board with cells
   */
  private createEmptyBoard(id: string, width: 4 = 4, height = 3): Board {
    const cells: Cell[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        cells.push({ x, y, tile: null });
      }
    }

    return {
      id,
      version: 0,
      width: 4,
      height,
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
   * Update cells after tile placement
   */
  updateCellsAfterPlacement(board: Board, tile: Tile): Board {
    if (!tile.position) return board;

    const tilePos = tile.position;
    const updatedCells = board.cells.map((cell) => {
      const isOccupied =
        cell.x >= tilePos.x &&
        cell.x < tilePos.x + tile.size.width &&
        cell.y >= tilePos.y &&
        cell.y < tilePos.y + tile.size.height;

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
   * Check if a position is valid for tile placement
   */
  canPlaceTile(
    board: Board,
    position: { x: number; y: number },
    size: { width: number; height: number },
    excludeTileId?: string,
  ): boolean {
    // Check bounds
    if (position.x < 0 || position.x >= board.width || position.y < 0) {
      return false;
    }

    const bottomRight = {
      x: position.x + size.width - 1,
      y: position.y + size.height - 1,
    };

    if (bottomRight.x >= board.width || bottomRight.y >= board.height) {
      return false;
    }

    // Check if cells are empty (or occupied by the tile being resized)
    for (let dy = 0; dy < size.height; dy++) {
      for (let dx = 0; dx < size.width; dx++) {
        const cell = board.cells.find(
          (c) => c.x === position.x + dx && c.y === position.y + dy,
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
   * Expand board height if needed
   */
  expandBoardIfNeeded(board: Board, requiredHeight: number): Board {
    if (requiredHeight <= board.height) {
      return board;
    }

    const additionalCells: Cell[] = [];
    for (let y = board.height; y < requiredHeight; y++) {
      for (let x = 0; x < board.width; x++) {
        additionalCells.push({ x, y, tile: null });
      }
    }

    return {
      ...board,
      height: requiredHeight,
      cells: [...board.cells, ...additionalCells],
    };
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
   */
  applyDiff(
    boardId: string,
    expectedVersion: number,
    diff: TileDiff,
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

    // CRITICAL FIX: Update the tile object itself
    this.updateTileFromDiff(boardId, diff);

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
   * Handles insert, delete, and update operations
   */
  private applyDiffToBoard(board: Board, diff: TileDiff): Board {
    console.log(`[applyDiffToBoard] Input board version: ${board.version}`);
    const newBoard = { ...board, version: board.version + 1, updatedAt: new Date().toISOString() };
    console.log(`[applyDiffToBoard] Output board version: ${newBoard.version}`);

    // Handle delete operation (after = null)
    if (diff.after === null) {
      return this.clearCellsForTile(newBoard, diff.tileId);
    }

    // Handle insert operation (before = null)
    if (diff.before === null) {
      const tile: Tile = {
        id: diff.tileId,
        ...(diff.after as any),
      };

      // Expand board if needed
      if (tile.position) {
        const requiredHeight = tile.position.y + tile.size.height;
        if (requiredHeight > newBoard.height) {
          const expanded = this.expandBoardIfNeeded(newBoard, requiredHeight);
          return this.updateCellsAfterPlacement(expanded, tile);
        }
      }

      return this.updateCellsAfterPlacement(newBoard, tile);
    }

    // Handle update operation (resize or move)
    // First clear old position
    let updated = this.clearCellsForTile(newBoard, diff.tileId);

    // Get the tile and merge with after state
    const currentTile = this.getTile(diff.tileId);
    if (!currentTile) {
      console.warn(`Tile ${diff.tileId} not found`);
      return board;
    }

    const updatedTile: Tile = {
      ...currentTile,
      ...(diff.after as any),
    };

    // Expand board if needed
    if (updatedTile.position) {
      const requiredHeight = updatedTile.position.y + updatedTile.size.height;
      if (requiredHeight > updated.height) {
        updated = this.expandBoardIfNeeded(updated, requiredHeight);
      }
    }

    // Place at new position
    return this.updateCellsAfterPlacement(updated, updatedTile);
  }
}
