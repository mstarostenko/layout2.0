/**
 * INSERT_ROW action
 */

import type { Imprint, Board } from "~/types/board"
import type { RowChange } from "./diff"
import { DiffSource } from "~/types/diff"
import { stripTypename } from "~/utils/diff"
import { InsertRow } from "shared-board-actions"
import type { Imprint as SharedImprint, RowChange as SharedRowChange } from "shared-board-actions"

/**
 * Create INSERT_ROW commit
 * @param imprint - Current imprint state
 * @param afterRowId - Insert after this row (null = insert at beginning)
 * @returns RowChange commit
 */
export function createCommit(imprint: Imprint, afterRowId: string | null): RowChange {
	const newRowId = crypto.randomUUID()

	// Determine order for new row (always use integer order)
	let newOrder: number
	if (afterRowId === null) {
		// Insert at beginning (order = 0, backend will shift other rows)
		newOrder = 0
	} else {
		// Find the row to insert after
		const afterRow = imprint.board.rows.find((r) => r.id === afterRowId)
		if (!afterRow) {
			throw new Error(`Cannot insert row: row ${afterRowId} not found`)
		}

		// Insert after this row with order = afterRow.order + 1
		// Backend will shift all rows with order >= newOrder by +1
		newOrder = afterRow.order + 1
	}

	const change: RowChange = {
		diff: [
			{
				rowId: newRowId,
				before: null,
				after: { order: newOrder },
			},
		],
		meta: {
			operationType: "INSERT_ROW",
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
	const isValid = InsertRow.canCommit(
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
	return InsertRow.commit(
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
