
/*
 * -------------------------------------------------------
 * THIS FILE WAS AUTOMATICALLY GENERATED (DO NOT MODIFY)
 * -------------------------------------------------------
 */

/* tslint:disable */
/* eslint-disable */

export class PositionInput {
    x: number;
    rowId: string;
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
}

export class ResizeTileInput {
    boardId: string;
    tileId: string;
    newSize: DimensionsInput;
    expectedVersion: number;
}

export class SwapTilesInput {
    boardId: string;
    sourceTileId: string;
    targetTileId: string;
    maintainSizes: boolean;
    expectedVersion: number;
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
    operationType: string;
}

export class RowDiffDataInput {
    order: number;
}

export class RowDiffInput {
    rowId: string;
    before?: Nullable<RowDiffDataInput>;
    after?: Nullable<RowDiffDataInput>;
    operationType: string;
}

export class ApplyDiffInput {
    imprintId: string;
    version: number;
    tileDiff?: Nullable<TileDiffInput>;
    rowDiff?: Nullable<RowDiffInput>;
}

export class TodoItemDiffDataInput {
    text?: Nullable<string>;
    completed?: Nullable<boolean>;
    order?: Nullable<number>;
    createdAt?: Nullable<string>;
}

export class TodoDiffInput {
    itemId: string;
    before?: Nullable<TodoItemDiffDataInput>;
    after?: Nullable<TodoItemDiffDataInput>;
    operationType: string;
}

export class ApplyTodoDiffInput {
    listId: string;
    version: number;
    diff: TodoDiffInput;
}

export class Row {
    id: string;
    order: number;
    createdAt: string;
}

export class Position {
    x: number;
    rowId: string;
}

export class Dimensions {
    width: number;
    height: number;
}

export class Cell {
    x: number;
    rowId: string;
    tile?: Nullable<Tile>;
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
    rows: Row[];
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
    operationType: string;
}

export class RowDiffData {
    order: number;
}

export class RowDiff {
    rowId: string;
    before?: Nullable<RowDiffData>;
    after?: Nullable<RowDiffData>;
    operationType: string;
}

export class Imprint {
    id: string;
    board: Board;
    pool: Tile[];
}

export class DiffMutationResponse {
    ok: boolean;
    latestVersion?: Nullable<number>;
    latestImprint?: Nullable<Imprint>;
    latestHistory?: Nullable<Diff[]>;
}

export abstract class IQuery {
    abstract imprint(id: string): Imprint | Promise<Imprint>;

    abstract todoList(id: string): TodoList | Promise<TodoList>;

    abstract todoListHistory(id: string): TodoDiff[] | Promise<TodoDiff[]>;
}

export abstract class IMutation {
    abstract placeTile(input: PlaceTileInput): BoardOperationResult | Promise<BoardOperationResult>;

    abstract resizeTile(input: ResizeTileInput): BoardOperationResult | Promise<BoardOperationResult>;

    abstract swapTiles(input: SwapTilesInput): BoardOperationResult | Promise<BoardOperationResult>;

    abstract applyDiff(input: ApplyDiffInput): DiffMutationResponse | Promise<DiffMutationResponse>;

    abstract applyTodoDiff(input: ApplyTodoDiffInput): ApplyTodoDiffResponse | Promise<ApplyTodoDiffResponse>;
}

export class TodoItem {
    id: string;
    listId: string;
    text: string;
    completed: boolean;
    order: number;
    createdAt: string;
}

export class TodoList {
    id: string;
    version: number;
    items: TodoItem[];
    updatedAt: string;
    updatedBy: string;
}

export class TodoItemDiffData {
    text?: Nullable<string>;
    completed?: Nullable<boolean>;
    order?: Nullable<number>;
    createdAt?: Nullable<string>;
}

export class TodoDiff {
    itemId: string;
    before?: Nullable<TodoItemDiffData>;
    after?: Nullable<TodoItemDiffData>;
    operationType: string;
}

export class ApplyTodoDiffResponse {
    ok: boolean;
    latestVersion?: Nullable<number>;
    latestList?: Nullable<TodoList>;
    latestHistory?: Nullable<TodoDiff[]>;
}

export type Diff = TileDiff | RowDiff;
type Nullable<T> = T | null;
