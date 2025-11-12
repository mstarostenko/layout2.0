/**
 * In-memory data store for boards and tiles
 * This can be replaced with a real database later
 */

import { Injectable } from '@nestjs/common';
import { Board, Cell, Tile } from './board.types';

interface DataStore {
  boards: Map<string, Board>;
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

    // Create a demo board
    const board1 = this.createEmptyBoard('board-1', 4, 5);
    this.store.boards.set('board-1', board1);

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
        cells.push({ x, y, tileId: null });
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
    return this.store.boards.get(id);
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
   */
  updateBoard(board: Board): Board {
    board.updatedAt = new Date().toISOString();
    this.store.boards.set(board.id, board);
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
        return { ...cell, tileId: tile.id };
      }
      return cell;
    });

    return {
      ...board,
      cells: updatedCells,
      version: board.version + 1,
    };
  }

  /**
   * Clear cells occupied by a tile
   */
  clearCellsForTile(board: Board, tileId: string): Board {
    const updatedCells = board.cells.map((cell) => {
      if (cell.tileId === tileId) {
        return { ...cell, tileId: null };
      }
      return cell;
    });

    return {
      ...board,
      cells: updatedCells,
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

        if (cell.tileId !== null && cell.tileId !== excludeTileId) {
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
        additionalCells.push({ x, y, tileId: null });
      }
    }

    return {
      ...board,
      height: requiredHeight,
      cells: [...board.cells, ...additionalCells],
    };
  }
}
