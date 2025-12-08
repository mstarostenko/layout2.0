/**
 * REMOVE_ROW action
 */

import type { Imprint, Board } from "~/types/board"
import type { RowChange } from "./diff"
import { DiffSource } from "~/types/diff"
import { stripTypename } from "~/utils/diff"
import { RemoveRow } from "shared-board-actions"
import type { Imprint as SharedImprint, RowChange as SharedRowChange } from "shared-board-actions"

/**
 * Create REMOVE_ROW commit
 * @param imprint - Current imprint state
 * @param rowId - ID of the row to remove
 * @returns RowChange commit
 */
export function createCommit(imprint: Imprint, rowId: string): RowChange {
	// Find the row to remove
	const row = imprint.board.rows.find((r) => r.id === rowId)
	if (!row) {
		throw new Error(`Cannot remove row: row ${rowId} not found`)
	}

	// Find all tiles on the row being removed
	const tilesInRow = imprint.board.cells
		.filter((c) => c.position.rowId === rowId && c.tileArea)
		.map((c) => ({
			tileId: c.tileArea!.tile.id,
			x: c.position.x,
			size: c.tileArea!.size,
		}))

	const change: RowChange = {
		diff: [
			{
				rowId: row.id,
				before: {
					order: row.order,
					tiles: tilesInRow.length > 0 ? tilesInRow : undefined,
				},
				after: null,
			},
		],
		meta: {
			operationType: "REMOVE_ROW",
			source: DiffSource.USER,
		},
	}

	return change
}

/**
 * Check if commit can be committed
 * @returns [isValid, commit]
 */
export function canCommit(imprint: Imprint, commitData: RowChange): [boolean, RowChange] {
	const isValid = RemoveRow.canCommit(
		imprint as unknown as SharedImprint,
		commitData as unknown as SharedRowChange,
	)
	return [isValid, commitData]
}

/**
 * Commit change to imprint (client-side optimistic update)
 * Proxies to shared action
 */
export function commit(imprint: Imprint, commitData: RowChange): Imprint {
	return RemoveRow.commit(
		imprint as unknown as SharedImprint,
		commitData as unknown as SharedRowChange,
	) as unknown as Imprint
}

/**
 * Submit to server via BFF action
 */
export function submit(
	commitData: RowChange,
	boardId: string,
	version: number,
	fetcher: any,
) {
	const formData = new FormData()
	formData.append("input", JSON.stringify({
		imprintId: boardId,
		version,
		diff: stripTypename(commitData),
	}))
	fetcher.submit(formData, { method: "POST" })
}
