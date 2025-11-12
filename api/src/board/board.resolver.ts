import { Resolver, Query, Mutation, Args, Subscription } from "@nestjs/graphql";
import { PubSub } from "graphql-subscriptions";
import { BoardStore } from "./board.store";
import { BoardOperationResult } from "./board.types";

const pubsub = new PubSub();
const BOARD_UPDATED = "BOARD_UPDATED";

@Resolver("Board")
export class BoardResolver {
  constructor(private readonly boardStore: BoardStore) {}

  @Query("board")
  getBoard(@Args("id") id: string) {
    return this.boardStore.getBoard(id);
  }

  @Query("availableTiles")
  getAvailableTiles(@Args("boardId") boardId: string) {
    return this.boardStore.getAvailableTiles(boardId);
  }

  @Mutation("placeTile")
  placeTile(@Args("input") input: any): BoardOperationResult {
    const { boardId, tileId, position, expectedVersion } = input;
    const userId = "system"; // Could extract from context

    let board = this.boardStore.getBoard(boardId);
    const tile = this.boardStore.getTile(tileId);

    if (!board) throw new Error(`Board ${boardId} not found`);
    if (!tile) throw new Error(`Tile ${tileId} not found`);

    // Check version for conflict
    if (board.version !== expectedVersion) {
      return {
        success: false,
        board,
        conflict: {
          expectedVersion,
          actualVersion: board.version,
          conflictingOperation: "placeTile",
          updatedBy: board.updatedBy,
        },
        appliedVersion: board.version,
      };
    }

    if (tile.boardId !== null && tile.boardId !== boardId) {
      throw new Error(`Tile ${tileId} is already placed on another board`);
    }

    // Calculate required height
    const requiredHeight = position.y + tile.size.height;
    if (requiredHeight > board.height) {
      board = this.boardStore.expandBoardIfNeeded(board, requiredHeight);
    }

    // Check if position is valid
    if (!this.boardStore.canPlaceTile(board, position, tile.size)) {
      throw new Error(
        `Cannot place tile at position (${position.x}, ${position.y})`,
      );
    }

    // Update tile
    const updatedTile = { ...tile, boardId, position };
    this.boardStore.updateTile(updatedTile);

    // Update board cells
    board = this.boardStore.updateCellsAfterPlacement(board, updatedTile);
    board.updatedBy = userId;
    board = this.boardStore.updateBoard(board);

    // Publish update
    pubsub.publish(BOARD_UPDATED, { boardUpdated: board, boardId });

    return {
      success: true,
      board,
      appliedVersion: board.version,
    };
  }

  @Mutation("resizeTile")
  resizeTile(@Args("input") input: any): BoardOperationResult {
    const { boardId, tileId, newSize, expectedVersion } = input;
    const userId = "system";

    let board = this.boardStore.getBoard(boardId);
    const tile = this.boardStore.getTile(tileId);

    if (!board) throw new Error(`Board ${boardId} not found`);
    if (!tile) throw new Error(`Tile ${tileId} not found`);

    // Check version for conflict
    if (board.version !== expectedVersion) {
      return {
        success: false,
        board,
        conflict: {
          expectedVersion,
          actualVersion: board.version,
          conflictingOperation: "resizeTile",
          updatedBy: board.updatedBy,
        },
        appliedVersion: board.version,
      };
    }

    if (tile.boardId !== boardId) {
      throw new Error(`Tile ${tileId} is not on board ${boardId}`);
    }

    if (!tile.position) {
      throw new Error(`Tile ${tileId} does not have a position`);
    }

    // Validate size
    if (
      newSize.width < 1 ||
      newSize.width > 3 ||
      newSize.height < 1 ||
      newSize.height > 3
    ) {
      throw new Error("Tile size must be between 1x1 and 3x3");
    }

    // Calculate required height
    const requiredHeight = tile.position.y + newSize.height;
    if (requiredHeight > board.height) {
      board = this.boardStore.expandBoardIfNeeded(board, requiredHeight);
    }

    // Clear old cells
    board = this.boardStore.clearCellsForTile(board, tileId);

    // Check if new size fits
    if (!this.boardStore.canPlaceTile(board, tile.position, newSize, tileId)) {
      board = this.boardStore.updateCellsAfterPlacement(board, tile);
      throw new Error(
        `Cannot resize tile to ${newSize.width}x${newSize.height} at current position`,
      );
    }

    // Update tile size
    const updatedTile = {
      ...tile,
      size: {
        width: newSize.width,
        height: newSize.height,
      },
    };
    this.boardStore.updateTile(updatedTile);

    // Update board cells
    board = this.boardStore.updateCellsAfterPlacement(board, updatedTile);
    board.version += 1;
    board.updatedBy = userId;
    board = this.boardStore.updateBoard(board);

    // Publish update
    pubsub.publish(BOARD_UPDATED, { boardUpdated: board, boardId });

    return {
      success: true,
      board,
      appliedVersion: board.version,
    };
  }

  @Mutation("swapTiles")
  swapTiles(@Args("input") input: any): BoardOperationResult {
    throw new Error("swapTiles not implemented yet");
  }

  @Subscription("boardUpdated")
  boardUpdated(@Args("boardId") boardId: string) {
    return pubsub.asyncIterator(BOARD_UPDATED);
  }
}
