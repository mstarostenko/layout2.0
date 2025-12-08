/**
 * INSERT_ROW action logic
 * Shared between client and server
 */

import type { Imprint, Board, Row, RowChange } from "../types"

/**
 * Private: Check if UNDO can be reverted
 * Trust the history - always valid
 */
function canRevertCommit(_imprint: Imprint, _change: RowChange): boolean {
	return true
}

/**
 * Private: Revert INSERT_ROW (pure application without checks)
 * UNDO for INSERT means REMOVE the row
 */
function revertCommit(imprint: Imprint, change: RowChange): Imprint {
	const item = change.diff[0]

	const removedRow = imprint.board.rows.find((r) => r.id === item.rowId)!
	const removedOrder = removedRow.order

	const updatedRows = imprint.board.rows
		.filter((r) => r.id !== item.rowId)
		.map((row) => {
			if (row.order > removedOrder) {
				return { ...row, order: row.order - 1 }
			}
			return row
		})
		.sort((a, b) => a.order - b.order)

	const updatedCells = imprint.board.cells.filter((c) => c.position.rowId !== item.rowId)

	return {
		...imprint,
		board: {
			...imprint.board,
			rows: updatedRows,
			cells: updatedCells,
		},
		pool: imprint.pool, // Pool unchanged for INSERT_ROW
	}
}

/**
 * Check if INSERT_ROW change can be committed
 * Validates all preconditions
 */
export function canCommit(imprint: Imprint, change: RowChange): boolean {
	if (change.meta.source === "UNDO") {
		return canRevertCommit(imprint, change)
	}

	const item = change.diff[0]

	// Check idempotency - row should not already exist
	const rowExists = imprint.board.rows.some((r) => r.id === item.rowId)
	if (rowExists) {
		return false
	}

	// Check if after is present
	if (item.after === null) {
		return false
	}

	return true
}

/**
 * Commit INSERT_ROW change to imprint
 * Pure transformation - assumes canCommit was called
 */
export function commit(imprint: Imprint, change: RowChange): Imprint {
	if (change.meta.source === "UNDO") {
		return revertCommit(imprint, change)
	}

	const item = change.diff[0]

	const newRow: Row = {
		id: item.rowId,
		order: item.after!.order,
		createdAt: new Date().toISOString(),
	}

	const updatedRows = imprint.board.rows.map((row) => {
		if (row.order >= newRow.order) {
			return { ...row, order: row.order + 1 }
		}
		return row
	})

	updatedRows.push(newRow)
	updatedRows.sort((a, b) => a.order - b.order)

	const newCells = [
		{ position: { x: 0, rowId: item.rowId }, tileArea: null },
		{ position: { x: 1, rowId: item.rowId }, tileArea: null },
		{ position: { x: 2, rowId: item.rowId }, tileArea: null },
		{ position: { x: 3, rowId: item.rowId }, tileArea: null },
	]

	return {
		...imprint,
		board: {
			...imprint.board,
			rows: updatedRows,
			cells: [...imprint.board.cells, ...newCells],
		},
		pool: imprint.pool, // Pool unchanged for INSERT_ROW
	}
}
