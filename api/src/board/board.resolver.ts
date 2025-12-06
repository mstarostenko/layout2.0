import { Resolver, Query, Mutation, Args } from "@nestjs/graphql";
import { BoardStore } from "./board.store";
import { BoardOperationResult, DiffMutationResponse, TileDiff, RowDiff, Diff, Imprint } from "./board.types";

@Resolver("Board")
export class BoardResolver {
  constructor(private readonly boardStore: BoardStore) {}

  @Query("imprint")
  getImprint(@Args("id") id: string): Imprint {
    return this.boardStore.getImprint(id);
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

    // Validate that target row exists
    const targetRow = board.rows.find(r => r.id === position.rowId);
    if (!targetRow) {
      throw new Error(`Row ${position.rowId} not found`);
    }

    // Check if position is valid
    if (!this.boardStore.canPlaceTile(board, position, tile.size)) {
      throw new Error(
        `Cannot place tile at position (${position.x}, ${position.rowId})`,
      );
    }

    // Update tile
    const updatedTile = { ...tile, boardId, position };
    this.boardStore.updateTile(updatedTile);

    // Update board cells
    board = this.boardStore.updateCellsAfterPlacement(board, updatedTile);
    board.updatedBy = userId;
    board = this.boardStore.updateBoard(board);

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

    // Validate that target row exists and there are enough rows below
    const targetRow = board.rows.find(r => r.id === tile.position!.rowId);
    if (!targetRow) {
      throw new Error(`Row ${tile.position!.rowId} not found`);
    }

    const sortedRows = [...board.rows].sort((a, b) => a.order - b.order);
    const startRowIndex = sortedRows.findIndex(r => r.id === targetRow.id);
    if (startRowIndex + newSize.height > sortedRows.length) {
      throw new Error(`Not enough rows below to resize tile to height ${newSize.height}`);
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

  @Mutation("applyDiff")
  applyDiff(@Args("input") input: any): DiffMutationResponse {
    const { imprintId, version, tileDiff, rowDiff } = input;

    // Determine which diff type was provided
    const diff: Diff = tileDiff || rowDiff;

    if ('tileId' in diff) {
      console.log(`Applying diff: ${diff.operationType} on tile ${(diff as TileDiff).tileId}`);
    } else {
      console.log(`Applying diff: ${diff.operationType} on row ${(diff as RowDiff).rowId}`);
    }

    return this.boardStore.applyDiff(imprintId, version, diff);
  }
}
