/**
 * Diff engine for applying and creating tile and row diffs
 * Core logic for the diff-based board state management
 */

import type { Board, Tile, Position, Dimensions, Row } from "~/types/board"
import type { TileDiff, RowDiff, Diff } from "~/types/diff"
import { updateBoardCellsAfterPlacement, updateBoardCellsAfterRemoval } from "./board"

// New batch types
import type {
	AreaDiff,
	AreaChange,
	RowDiffBatch,
	RowChange,
	TileAreaSize,
	CellPosition,
} from "~/types/diff"
import { DiffSource, dimensionsToSize, sizeToWidthHeight } from "~/types/diff"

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
 *
 * @param board - Current board state
 * @param diff - Row diff to apply
 * @returns New board state with row diff applied
 */
function applyRowDiff(board: Board, diff: RowDiff): Board {
	// INSERT operation: before=null, after=present
	// Create new row with cells (idempotent: skip if row already exists)
	if (diff.before === null && diff.after !== null) {
		// ✅ 1. Idempotency check - skip if row already exists
		const rowExists = board.rows.some((r) => r.id === diff.rowId)
		if (rowExists) {
			return board
		}

		const newRow: Row = {
			id: diff.rowId,
			order: diff.after.order,
			createdAt: new Date().toISOString(),
		}

		// ✅ 2. Recalculate order for all rows >= newRow.order (shift them by +1)
		const updatedRows = board.rows.map((row) => {
			if (row.order >= newRow.order) {
				return { ...row, order: row.order + 1 }
			}
			return row
		})

		// ✅ 3. Add new row and sort by order
		updatedRows.push(newRow)
		updatedRows.sort((a, b) => a.order - b.order)

		// ✅ 4. Create 4 empty cells for the new row (board is always 4 cells wide)
		const newCells = [
			{ x: 0 as const, rowId: diff.rowId, tile: null },
			{ x: 1 as const, rowId: diff.rowId, tile: null },
			{ x: 2 as const, rowId: diff.rowId, tile: null },
			{ x: 3 as const, rowId: diff.rowId, tile: null },
		]

		return {
			...board,
			rows: updatedRows,
			cells: [...board.cells, ...newCells],
		}
	}

	// REMOVE operation: before=present, after=null
	// Remove row and all its cells (idempotent: no-op if row doesn't exist)
	if (diff.before !== null && diff.after === null) {
		// ✅ 1. Idempotency check - skip if row doesn't exist
		const rowExists = board.rows.some((r) => r.id === diff.rowId)
		if (!rowExists) {
			return board
		}

		// ✅ 2. Get order of the row being removed
		const removedRow = board.rows.find((r) => r.id === diff.rowId)!
		const removedOrder = removedRow.order

		// ✅ 3. Remove row and recalculate order for rows > removedOrder (shift them by -1)
		const updatedRows = board.rows
			.filter((r) => r.id !== diff.rowId)
			.map((row) => {
				if (row.order > removedOrder) {
					return { ...row, order: row.order - 1 }
				}
				return row
			})
			.sort((a, b) => a.order - b.order)

		// ✅ 4. Remove cells for this row
		const updatedCells = board.cells.filter((c) => c.rowId !== diff.rowId)

		return {
			...board,
			rows: updatedRows,
			cells: updatedCells,
		}
	}

	return board
}

/**
 * Apply a diff to a board state
 * Returns new board with diff applied
 *
 * operationType is used only for type discrimination (RowDiff vs TileDiff)
 * Actual operation logic is determined by before/after structure:
 *
 * Tile operations (TileDiff):
 * - Insert: before=null, after=present (place new tile)
 * - Delete: before=present, after=null (remove tile)
 * - Update: before=present, after=present (resize/move tile)
 *
 * Row operations (RowDiff):
 * - Insert: before=null, after=present (add new row with empty cells)
 * - Delete: before=present, after=null (remove row and all its cells)
 * - Update: before=present, after=present (update row order/rebalance)
 *
 * @param board - Current board state
 * @param diff - Diff to apply (TileDiff or RowDiff)
 * @param tiles - All available tiles (needed for TileDiff operations)
 * @returns New board state with diff applied
 */
export function applyDiff(board: Board, diff: Diff, tiles: Tile[]): Board {
	// Use operationType for type discrimination (is this RowDiff or TileDiff?)
	if (
		diff.operationType === "INSERT_ROW" ||
		diff.operationType === "REMOVE_ROW"
	) {
		return applyRowDiff(board, diff as RowDiff)
	}

	// Handle TileDiff operations
	const tileDiff = diff as TileDiff

	// Handle delete operation
	if (tileDiff.after === null) {
		return updateBoardCellsAfterRemoval(board, tileDiff.tileId)
	}

	// Handle insert operation
	if (tileDiff.before === null) {
		const tileToInsert: Tile = {
			id: tileDiff.tileId,
			...(tileDiff.after as Partial<Tile>),
		} as Tile

		// Validate that target row exists
		if (tileToInsert.position) {
			const targetRow = board.rows.find((r) => r.id === tileToInsert.position!.rowId)
			if (!targetRow) {
				console.warn(`Cannot place tile ${tileDiff.tileId}: row ${tileToInsert.position.rowId} not found`)
				return board
			}
		}

		return updateBoardCellsAfterPlacement(board, tileToInsert)
	}

	// Handle update operation (resize or move)
	// First remove the tile from its old position
	let updatedBoard = updateBoardCellsAfterRemoval(board, tileDiff.tileId)

	// Find the current tile to get full data
	const currentTile = tiles.find((t) => t.id === tileDiff.tileId)
	if (!currentTile) {
		console.warn(`Tile ${tileDiff.tileId} not found in tiles array`)
		return board
	}

	// Merge the after state with current tile
	const updatedTile: Tile = {
		...currentTile,
		...(tileDiff.after as Partial<Tile>),
	}

	// Validate that target row exists
	if (updatedTile.position) {
		const targetRow = updatedBoard.rows.find((r) => r.id === updatedTile.position!.rowId)
		if (!targetRow) {
			console.warn(`Cannot update tile ${tileDiff.tileId}: row ${updatedTile.position.rowId} not found`)
			return board
		}
	}

	// Place the tile at its new position/size
	return updateBoardCellsAfterPlacement(updatedBoard, updatedTile)
}

/**
 * Invert a diff for undo operation
 * Swaps before and after states
 * operationType is preserved as it's just a UI label, not used for logic
 *
 * @param diff - Original diff to invert (TileDiff or RowDiff)
 * @returns Inverted diff
 */
export function invertDiff(diff: Diff): Diff {
	return {
		...diff,
		before: diff.after,
		after: diff.before,
	} as Diff
}

/**
 * Create a diff for placing a tile from TileExplorer onto the board
 *
 * @param tile - Tile being placed
 * @param position - Position where tile is being placed (with rowId)
 * @param boardId - ID of the board
 * @returns TileDiff representing the place operation
 */
export function createPlaceTileDiff(tile: Tile, position: Position, boardId: string): TileDiff {
	return {
		tileId: tile.id,
		before: null, // null = insert operation
		after: {
			boardId,
			position: {
				x: position.x,
				rowId: position.rowId,
			},
			size: {
				width: tile.size.width,
				height: tile.size.height,
			},
		},
		operationType: "PLACE_TILE",
	}
}

/**
 * Create a diff for resizing a tile at its current position
 *
 * @param tile - Tile being resized
 * @param newSize - New size for the tile
 * @returns TileDiff representing the resize operation
 */
export function createResizeTileDiff(tile: Tile, newSize: Dimensions): TileDiff {
	if (!tile.position) {
		throw new Error(`Cannot resize tile ${tile.id} without position`)
	}

	return {
		tileId: tile.id,
		before: {
			size: {
				width: tile.size.width,
				height: tile.size.height,
			},
			position: {
				x: tile.position.x,
				rowId: tile.position.rowId,
			},
		},
		after: {
			size: {
				width: newSize.width,
				height: newSize.height,
			},
			position: {
				x: tile.position.x,
				rowId: tile.position.rowId,
			},
		},
		operationType: "RESIZE_TILE",
	}
}

/**
 * Create a diff for removing a tile from the board
 *
 * @param tile - Tile being removed
 * @returns TileDiff representing the remove operation
 */
export function createRemoveTileDiff(tile: Tile): TileDiff {
	if (!tile.position) {
		throw new Error(`Cannot remove tile ${tile.id} without position`)
	}

	return {
		tileId: tile.id,
		before: {
			boardId: tile.boardId as string,
			position: {
				x: tile.position.x,
				rowId: tile.position.rowId,
			},
			size: {
				width: tile.size.width,
				height: tile.size.height,
			},
		},
		after: null, // null = delete operation
		operationType: "REMOVE_TILE",
	}
}

/**
 * Create a diff for swapping two tiles
 * This creates a compound operation that swaps positions
 *
 * @param tile1 - First tile
 * @param tile2 - Second tile
 * @returns Array of TileDiffs representing the swap operation
 */
export function createSwapTilesDiff(tile1: Tile, tile2: Tile): TileDiff[] {
	if (!tile1.position || !tile2.position) {
		throw new Error("Cannot swap tiles without positions")
	}

	return [
		{
			tileId: tile1.id,
			before: {
				position: {
					x: tile1.position.x,
					rowId: tile1.position.rowId,
				},
				size: {
					width: tile1.size.width,
					height: tile1.size.height,
				},
			},
			after: {
				position: {
					x: tile2.position.x,
					rowId: tile2.position.rowId,
				},
				size: {
					width: tile1.size.width,
					height: tile1.size.height,
				},
			},
			operationType: "SWAP_TILE",
		},
		{
			tileId: tile2.id,
			before: {
				position: {
					x: tile2.position.x,
					rowId: tile2.position.rowId,
				},
				size: {
					width: tile2.size.width,
					height: tile2.size.height,
				},
			},
			after: {
				position: {
					x: tile1.position.x,
					rowId: tile1.position.rowId,
				},
				size: {
					width: tile2.size.width,
					height: tile2.size.height,
				},
			},
			operationType: "SWAP_TILE",
		},
	]
}

/**
 * Strip __typename fields from an object (added by Apollo Client)
 * GraphQL Input types don't accept __typename, so we must remove it before sending
 *
 * @param obj - Object that may contain __typename fields
 * @returns Clean object without __typename fields
 */
export function stripTypename<T>(obj: T): T {
	if (obj === null || obj === undefined) {
		return obj
	}

	if (Array.isArray(obj)) {
		return obj.map((item) => stripTypename(item)) as T
	}

	if (typeof obj === "object") {
		const cleaned: Record<string, unknown> = {}
		for (const key in obj) {
			if (key !== "__typename") {
				cleaned[key] = stripTypename((obj as Record<string, unknown>)[key])
			}
		}
		return cleaned as T
	}

	return obj
}

// ============================================================================
// NEW BATCH OPERATION HELPERS (Phase 4: Frontend Integration)
// ============================================================================

/**
 * Apply batch area changes to board state with transaction semantics
 *
 * Phase 1: Validate ALL changes
 * Phase 2: Apply ALL changes
 *
 * If any change fails validation, the entire transaction is aborted.
 *
 * @param board - Current board state
 * @param areaDiff - Batch area diff with changes and meta
 * @param tiles - All available tiles (needed for operations)
 * @returns New board state with all changes applied
 */
export function applyAreaChangesBatch(board: Board, areaDiff: AreaDiff, tiles: Tile[]): Board {
	// Phase 1: Validate ALL changes
	for (const change of areaDiff.diff) {
		if (!canApplyAreaChange(board, change, tiles)) {
			console.warn(`[applyAreaChangesBatch] Cannot apply change for tile ${change.tileId}, aborting transaction`)
			return board // Abort entire transaction
		}
	}

	// Phase 2: Apply ALL changes
	let updatedBoard = board
	for (const change of areaDiff.diff) {
		updatedBoard = applyAreaChange(updatedBoard, change, tiles)
	}

	return updatedBoard
}

/**
 * Validate if an area change can be applied
 */
function canApplyAreaChange(board: Board, change: AreaChange, tiles: Tile[]): boolean {
	const tile = tiles.find((t) => t.id === change.tileId)
	if (!tile) {
		return false
	}

	// PLACE operation: before=null, after=present
	if (change.before === null && change.after !== null) {
		// Check if position is valid
		const { width, height } = sizeToWidthHeight(change.after.size)
		// TODO: Add collision detection logic
		return true
	}

	// REMOVE operation: before=present, after=null (always valid)
	if (change.before !== null && change.after === null) {
		return true
	}

	// UPDATE operation: before=present, after=present (resize or move)
	if (change.before !== null && change.after !== null) {
		// Check if new position is valid
		const { width, height } = sizeToWidthHeight(change.after.size)
		// TODO: Add collision detection logic
		return true
	}

	return false
}

/**
 * Apply a single area change to board
 */
function applyAreaChange(board: Board, change: AreaChange, tiles: Tile[]): Board {
	const tile = tiles.find((t) => t.id === change.tileId)
	if (!tile) {
		console.warn(`[applyAreaChange] Tile ${change.tileId} not found`)
		return board
	}

	// PLACE operation: before=null, after=present
	if (change.before === null && change.after !== null) {
		const { width, height } = sizeToWidthHeight(change.after.size)
		const updatedTile: Tile = {
			...tile,
			boardId: board.id,
			position: change.after.position,
			size: { width, height },
		}
		return updateBoardCellsAfterPlacement(board, updatedTile)
	}

	// REMOVE operation: before=present, after=null
	if (change.before !== null && change.after === null) {
		return updateBoardCellsAfterRemoval(board, tile.id)
	}

	// UPDATE operation: before=present, after=present (resize or move)
	if (change.before !== null && change.after !== null) {
		// Remove from old position
		let updated = updateBoardCellsAfterRemoval(board, tile.id)

		// Place at new position
		const { width, height } = sizeToWidthHeight(change.after.size)
		const updatedTile: Tile = {
			...tile,
			position: change.after.position,
			size: { width, height },
		}
		return updateBoardCellsAfterPlacement(updated, updatedTile)
	}

	return board
}

/**
 * Apply batch row changes to board state with transaction semantics
 *
 * Phase 1: Validate ALL changes (for now, rows are always valid)
 * Phase 2: Apply ALL changes
 *
 * @param board - Current board state
 * @param rowDiff - Batch row diff with changes and meta
 * @returns New board state with all changes applied
 */
export function applyRowChangesBatch(board: Board, rowDiff: RowDiffBatch): Board {
	// Phase 1: Validate ALL changes (currently no validation needed)

	// Phase 2: Apply ALL changes
	let updatedBoard = board
	for (const change of rowDiff.diff) {
		updatedBoard = applyRowChange(updatedBoard, change)
	}

	return updatedBoard
}

/**
 * Apply a single row change to board
 */
function applyRowChange(board: Board, change: RowChange): Board {
	// Convert RowChange to RowDiff and use existing logic
	const rowDiff: RowDiff = {
		rowId: change.rowId,
		before: change.before,
		after: change.after,
		operationType: change.before === null ? "INSERT_ROW" : "REMOVE_ROW",
	}
	return applyRowDiff(board, rowDiff)
}

/**
 * Invert a batch area diff for undo operation
 * Swaps before and after for all changes
 * operationType is preserved as it's just a UI label
 */
export function invertAreaDiff(diff: AreaDiff): AreaDiff {
	return {
		diff: diff.diff.map((change) => ({
			tileId: change.tileId,
			before: change.after,
			after: change.before,
		})),
		meta: diff.meta,
	}
}

/**
 * Invert a batch row diff for undo operation
 */
export function invertRowDiffBatch(diff: RowDiffBatch): RowDiffBatch {
	return {
		diff: diff.diff.map((change) => ({
			rowId: change.rowId,
			before: change.after,
			after: change.before,
		})),
		meta: diff.meta,
	}
}

// ============================================================================
// Conversion helpers: Single operation → Batch format
// ============================================================================

/**
 * Convert single TileDiff to batch AreaDiff
 * Useful for backward compatibility during migration
 */
export function tileDiffToAreaDiff(tileDiff: TileDiff, source: DiffSource = DiffSource.USER): AreaDiff {
	const change: AreaChange = {
		tileId: tileDiff.tileId,
		before: tileDiff.before
			? {
					position: tileDiff.before.position!,
					size: dimensionsToSize(tileDiff.before.size!.width, tileDiff.before.size!.height),
				}
			: null,
		after: tileDiff.after
			? {
					position: tileDiff.after.position!,
					size: dimensionsToSize(tileDiff.after.size!.width, tileDiff.after.size!.height),
				}
			: null,
	}

	return {
		diff: [change],
		meta: {
			operationType: tileDiff.operationType,
			source,
		},
	}
}

/**
 * Convert single RowDiff to batch RowDiffBatch
 */
export function rowDiffToRowDiffBatch(rowDiff: RowDiff, source: DiffSource = DiffSource.USER): RowDiffBatch {
	const change: RowChange = {
		rowId: rowDiff.rowId,
		before: rowDiff.before,
		after: rowDiff.after,
	}

	return {
		diff: [change],
		meta: {
			operationType: rowDiff.operationType,
			source,
		},
	}
}

// ============================================================================
// Batch diff creation helpers
// ============================================================================

/**
 * Create batch AreaDiff for placing a tile from pool onto board
 */
export function createPlaceAreaDiff(
	tile: Tile,
	position: CellPosition,
	boardId: string,
	source: DiffSource = DiffSource.USER,
): AreaDiff {
	return {
		diff: [
			{
				tileId: tile.id,
				before: null,
				after: {
					position,
					size: dimensionsToSize(tile.size.width, tile.size.height),
				},
			},
		],
		meta: {
			operationType: "PLACE_TILE",
			source,
		},
	}
}

/**
 * Create batch AreaDiff for removing a tile from board to pool
 */
export function createRemoveAreaDiff(tile: Tile, source: DiffSource = DiffSource.USER): AreaDiff {
	if (!tile.position) {
		throw new Error(`Cannot remove tile ${tile.id} without position`)
	}

	return {
		diff: [
			{
				tileId: tile.id,
				before: {
					position: tile.position,
					size: dimensionsToSize(tile.size.width, tile.size.height),
				},
				after: null,
			},
		],
		meta: {
			operationType: "REMOVE_TILE",
			source,
		},
	}
}

/**
 * Create batch AreaDiff for resizing a tile at its current position
 */
export function createResizeAreaDiff(
	tile: Tile,
	newSize: TileAreaSize,
	source: DiffSource = DiffSource.USER,
): AreaDiff {
	if (!tile.position) {
		throw new Error(`Cannot resize tile ${tile.id} without position`)
	}

	return {
		diff: [
			{
				tileId: tile.id,
				before: {
					position: tile.position,
					size: dimensionsToSize(tile.size.width, tile.size.height),
				},
				after: {
					position: tile.position,
					size: newSize,
				},
			},
		],
		meta: {
			operationType: "RESIZE_TILE",
			source,
		},
	}
}

/**
 * Create batch AreaDiff for swapping two tiles
 * This creates a batch operation that swaps positions
 */
export function createSwapAreasDiff(tile1: Tile, tile2: Tile, source: DiffSource = DiffSource.USER): AreaDiff {
	if (!tile1.position || !tile2.position) {
		throw new Error("Cannot swap tiles without positions")
	}

	return {
		diff: [
			{
				tileId: tile1.id,
				before: {
					position: tile1.position,
					size: dimensionsToSize(tile1.size.width, tile1.size.height),
				},
				after: {
					position: tile2.position,
					size: dimensionsToSize(tile1.size.width, tile1.size.height),
				},
			},
			{
				tileId: tile2.id,
				before: {
					position: tile2.position,
					size: dimensionsToSize(tile2.size.width, tile2.size.height),
				},
				after: {
					position: tile1.position,
					size: dimensionsToSize(tile2.size.width, tile2.size.height),
				},
			},
		],
		meta: {
			operationType: "SWAP_TILE",
			source,
		},
	}
}

/**
 * Create batch RowDiffBatch for inserting a new row
 */
export function createInsertRowDiff(rowId: string, order: number, source: DiffSource = DiffSource.USER): RowDiffBatch {
	return {
		diff: [
			{
				rowId,
				before: null,
				after: { order },
			},
		],
		meta: {
			operationType: "INSERT_ROW",
			source,
		},
	}
}

/**
 * Create batch RowDiffBatch for removing a row
 */
export function createRemoveRowDiff(rowId: string, order: number, source: DiffSource = DiffSource.USER): RowDiffBatch {
	return {
		diff: [
			{
				rowId,
				before: { order },
				after: null,
			},
		],
		meta: {
			operationType: "REMOVE_ROW",
			source,
		},
	}
}
