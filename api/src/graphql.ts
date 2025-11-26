
/*
 * -------------------------------------------------------
 * THIS FILE WAS AUTOMATICALLY GENERATED (DO NOT MODIFY)
 * -------------------------------------------------------
 */

/* tslint:disable */
/* eslint-disable */

export class PositionInput {
    x: number;
    y: number;
}

export class DimensionsInput {
    width: number;
    height: number;
}

export class PlaceTileInput {
    boardId: string;
    tileId: string;
    position: PositionInput;
    expectedVersion: number;
    clientRequestId: string;
}

export class ResizeTileInput {
    boardId: string;
    tileId: string;
    newSize: DimensionsInput;
    expectedVersion: number;
    clientRequestId: string;
}

export class SwapTilesInput {
    boardId: string;
    sourceTileId: string;
    targetTileId: string;
    maintainSizes: boolean;
    expectedVersion: number;
    clientRequestId: string;
}

export class TileDiffDataInput {
    boardId?: Nullable<string>;
    position?: Nullable<PositionInput>;
    size?: Nullable<DimensionsInput>;
}

export class TileDiffInput {
    tileId: string;
    before?: Nullable<TileDiffDataInput>;
    after?: Nullable<TileDiffDataInput>;
    timestamp: number;
    operationType: string;
}

export class ApplyDiffInput {
    boardId: string;
    version: number;
    diff: TileDiffInput;
    clientRequestId: string;
}

export class Position {
    x: number;
    y: number;
}

export class Dimensions {
    width: number;
    height: number;
}

export class Cell {
    x: number;
    y: number;
    tileId?: Nullable<string>;
}

export class Tile {
    id: string;
    boardId?: Nullable<string>;
    position?: Nullable<Position>;
    size: Dimensions;
}

export class Board {
    id: string;
    version: number;
    width: number;
    height: number;
    cells: Cell[];
    updatedAt: string;
    updatedBy: string;
}

export class ConflictInfo {
    expectedVersion: number;
    actualVersion: number;
    conflictingOperation: string;
    updatedBy: string;
}

export class BoardOperationResult {
    success: boolean;
    board: Board;
    conflict?: Nullable<ConflictInfo>;
    appliedVersion: number;
}

export class TileDiffData {
    boardId?: Nullable<string>;
    position?: Nullable<Position>;
    size?: Nullable<Dimensions>;
}

export class TileDiff {
    tileId: string;
    before?: Nullable<TileDiffData>;
    after?: Nullable<TileDiffData>;
    timestamp: number;
    operationType: string;
}

export class DiffMutationResponse {
    ok: boolean;
    latestVersion?: Nullable<number>;
    latestState?: Nullable<Board>;
    latestHistory?: Nullable<TileDiff[]>;
}

export abstract class IQuery {
    abstract board(id: string): Nullable<Board> | Promise<Nullable<Board>>;

    abstract availableTiles(boardId: string): Tile[] | Promise<Tile[]>;
}

export abstract class IMutation {
    abstract placeTile(input: PlaceTileInput): BoardOperationResult | Promise<BoardOperationResult>;

    abstract resizeTile(input: ResizeTileInput): BoardOperationResult | Promise<BoardOperationResult>;

    abstract swapTiles(input: SwapTilesInput): BoardOperationResult | Promise<BoardOperationResult>;

    abstract applyDiff(input: ApplyDiffInput): DiffMutationResponse | Promise<DiffMutationResponse>;
}

type Nullable<T> = T | null;
