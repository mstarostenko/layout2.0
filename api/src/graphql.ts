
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

export class ApplySectionChangesInput {
    imprintId: string;
    version: number;
    diff: SectionChangeInput;
}

export class ApplyRowChangesInput {
    imprintId: string;
    version: number;
    diff: RowChangeInput;
}

export class ApplyAreaChangesInput {
    imprintId: string;
    version: number;
    diff: AreaChangeInput;
}

export class CellPositionInput {
    x: number;
    rowId: string;
}

export class AreaStateInput {
    position: CellPositionInput;
    size: TileAreaSize;
}

export class AreaChangeItemInput {
    tileId: string;
    before?: Nullable<AreaStateInput>;
    after?: Nullable<AreaStateInput>;
}

export class AreaMetaInput {
    operationType: string;
    source: DiffSource;
}

export class AreaChangeInput {
    diff: AreaChangeItemInput[];
    meta: AreaMetaInput;
}

export class RowTilePositionInput {
    tileId: string;
    x: number;
    size: TileAreaSize;
}

export class RowStateInput {
    order: number;
    tiles?: Nullable<RowTilePositionInput[]>;
}

export class RowChangeItemInput {
    rowId: string;
    before?: Nullable<RowStateInput>;
    after?: Nullable<RowStateInput>;
}

export class RowMetaInput {
    operationType: string;
    source: DiffSource;
}

export class RowChangeInput {
    diff: RowChangeItemInput[];
    meta: RowMetaInput;
}

export class SectionStateInput {
    order: number;
    title?: Nullable<string>;
    media?: Nullable<string>;
}

export class SectionChangeItemInput {
    sectionId: string;
    before?: Nullable<SectionStateInput>;
    after?: Nullable<SectionStateInput>;
}

export class SectionMetaInput {
    operationType: string;
    source: DiffSource;
}

export class SectionChangeInput {
    diff: SectionChangeItemInput[];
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

export class TileArea {
    position: CellPosition;
    size: TileAreaSize;
    tile: Tile;
}

export class Cell {
    position: CellPosition;
    tileArea?: Nullable<TileArea>;
}

export class Tile {
    id: string;
    title: string;
}

export class Board {
    id: string;
    version: number;
    history: BoardChange[];
    width: number;
    rows: Row[];
    cells: Cell[];
    updatedAt: string;
    updatedBy: string;
}

export class Imprint {
    id: string;
    board: Board;
    pool: Tile[];
}

export class CellPosition {
    x: number;
    rowId: string;
}

export class AreaState {
    position: CellPosition;
    size: TileAreaSize;
}

export class AreaChangeItem {
    tileId: string;
    before?: Nullable<AreaState>;
    after?: Nullable<AreaState>;
}

export class AreaMeta {
    operationType: string;
    source: DiffSource;
}

export class AreaChange {
    diff: AreaChangeItem[];
    meta: AreaMeta;
}

export class RowTilePosition {
    tileId: string;
    x: number;
    size: TileAreaSize;
}

export class RowState {
    order: number;
    tiles?: Nullable<RowTilePosition[]>;
}

export class RowChangeItem {
    rowId: string;
    before?: Nullable<RowState>;
    after?: Nullable<RowState>;
}

export class RowMeta {
    operationType: string;
    source: DiffSource;
}

export class RowChange {
    diff: RowChangeItem[];
    meta: RowMeta;
}

export class SectionState {
    order: number;
    title?: Nullable<string>;
    media?: Nullable<string>;
}

export class SectionChangeItem {
    sectionId: string;
    before?: Nullable<SectionState>;
    after?: Nullable<SectionState>;
}

export class SectionMeta {
    operationType: string;
    source: DiffSource;
}

export class SectionChange {
    diff: SectionChangeItem[];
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
    abstract applySectionChanges(input: ApplySectionChangesInput): ApplyBoardChangesResponse | Promise<ApplyBoardChangesResponse>;

    abstract applyRowChanges(input: ApplyRowChangesInput): ApplyBoardChangesResponse | Promise<ApplyBoardChangesResponse>;

    abstract applyAreaChanges(input: ApplyAreaChangesInput): ApplyBoardChangesResponse | Promise<ApplyBoardChangesResponse>;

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

export type BoardChange = AreaChange | RowChange | SectionChange;
type Nullable<T> = T | null;
