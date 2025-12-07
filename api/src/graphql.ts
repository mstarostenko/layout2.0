
/*
 * -------------------------------------------------------
 * THIS FILE WAS AUTOMATICALLY GENERATED (DO NOT MODIFY)
 * -------------------------------------------------------
 */

/* tslint:disable */
/* eslint-disable */

export enum TileAreaSize {
    w1h1 = "w1h1",
    w1h2 = "w1h2",
    w1h3 = "w1h3",
    w2h1 = "w2h1",
    w2h2 = "w2h2",
    w2h3 = "w2h3",
    w3h1 = "w3h1",
    w3h2 = "w3h2",
    w3h3 = "w3h3"
}

export enum DiffSource {
    USER = "USER",
    UNDO = "UNDO",
    REDO = "REDO"
}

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

export class CellPositionInput {
    x: number;
    rowId: string;
}

export class AreaStateInput {
    position: CellPositionInput;
    size: TileAreaSize;
}

export class AreaChangeInput {
    tileId: string;
    before?: Nullable<AreaStateInput>;
    after?: Nullable<AreaStateInput>;
}

export class AreaMetaInput {
    operationType: string;
    source: DiffSource;
}

export class AreaDiffInput {
    diff: AreaChangeInput[];
    meta: AreaMetaInput;
}

export class RowStateInput {
    order: number;
}

export class RowChangeInput {
    rowId: string;
    before?: Nullable<RowStateInput>;
    after?: Nullable<RowStateInput>;
}

export class RowMetaInput {
    operationType: string;
    source: DiffSource;
}

export class RowDiffBatchInput {
    diff: RowChangeInput[];
    meta: RowMetaInput;
}

export class SectionStateInput {
    order: number;
    title?: Nullable<string>;
    media?: Nullable<string>;
}

export class SectionChangeInput {
    sectionId: string;
    before?: Nullable<SectionStateInput>;
    after?: Nullable<SectionStateInput>;
}

export class SectionMetaInput {
    operationType: string;
    source: DiffSource;
}

export class SectionDiffInput {
    diff: SectionChangeInput[];
    meta: SectionMetaInput;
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

export interface Problem {
    message: string;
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

export class CellPosition {
    x: number;
    rowId: string;
}

export class AreaState {
    position: CellPosition;
    size: TileAreaSize;
}

export class AreaChange {
    tileId: string;
    before?: Nullable<AreaState>;
    after?: Nullable<AreaState>;
}

export class AreaMeta {
    operationType: string;
    source: DiffSource;
}

export class AreaDiff {
    diff: AreaChange[];
    meta: AreaMeta;
}

export class RowState {
    order: number;
}

export class RowChange {
    rowId: string;
    before?: Nullable<RowState>;
    after?: Nullable<RowState>;
}

export class RowMeta {
    operationType: string;
    source: DiffSource;
}

export class RowDiffBatch {
    diff: RowChange[];
    meta: RowMeta;
}

export class SectionState {
    order: number;
    title?: Nullable<string>;
    media?: Nullable<string>;
}

export class SectionChange {
    sectionId: string;
    before?: Nullable<SectionState>;
    after?: Nullable<SectionState>;
}

export class SectionMeta {
    operationType: string;
    source: DiffSource;
}

export class SectionDiff {
    diff: SectionChange[];
    meta: SectionMeta;
}

export class ApplyBoardChangesProblem implements Problem {
    message: string;
    latestImprint: Imprint;
}

export class ApplyBoardChangesResponse {
    data: Imprint;
    problems: ApplyBoardChangesProblem[];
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
