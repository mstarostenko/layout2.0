/**
 * SWAP_TILE action
 */

import type { Imprint, Tile, Board } from "~/types/board"
import type { AreaChange } from "./diff"
import { DiffSource } from "~/types/diff"
import { stripTypename } from "~/utils/diff"
import { SwapTile } from "shared-board-actions"
import type {
	Imprint as SharedImprint,
	AreaChange as SharedAreaChange,
} from "shared-board-actions"

/**
 * Create SWAP_TILE commit
 * @param imprint - Current imprint state
 * @param tile1Id - ID of first tile
 * @param tile2Id - ID of second tile
 * @returns AreaChange commit with two changes (swap)
 */
export function createCommit(imprint: Imprint, tile1Id: string, tile2Id: string): AreaChange {
	// Find both tileAreas on board
	const tileArea1 = imprint.board.cells.find((cell) => cell.tileArea?.tile.id === tile1Id)?.tileArea
	const tileArea2 = imprint.board.cells.find((cell) => cell.tileArea?.tile.id === tile2Id)?.tileArea

	if (!tileArea1) {
		throw new Error(`Cannot swap: tile ${tile1Id} not found on board`)
	}

	if (!tileArea2) {
		throw new Error(`Cannot swap: tile ${tile2Id} not found on board`)
	}

	const tile1 = tileArea1.tile
	const tile2 = tileArea2.tile

	const change: AreaChange = {
		diff: [
			{
				tileId: tile1.id,
				before: {
					position: { x: tileArea1.position.x, rowId: tileArea1.position.rowId },
					size: tileArea1.size,
				},
				after: {
					position: { x: tileArea2.position.x, rowId: tileArea2.position.rowId },
					size: tileArea1.size, // Keep original size
				},
			},
			{
				tileId: tile2.id,
				before: {
					position: { x: tileArea2.position.x, rowId: tileArea2.position.rowId },
					size: tileArea2.size,
				},
				after: {
					position: { x: tileArea1.position.x, rowId: tileArea1.position.rowId },
					size: tileArea2.size, // Keep original size
				},
			},
		],
		meta: {
			operationType: "SWAP_TILE",
			source: DiffSource.USER,
		},
	}

	return change
}

/**
 * Check if commit can be committed
 * @returns [isValid, commit]
 */
export function canCommit(imprint: Imprint, commitData: AreaChange): [boolean, AreaChange] {
	const isValid = SwapTile.canCommit(
		imprint as unknown as SharedImprint,
		commitData as unknown as SharedAreaChange,
	)
	return [isValid, commitData]
}

/**
 * Commit change to imprint (client-side optimistic update)
 * Proxies to shared action
 */
export function commit(imprint: Imprint, commitData: AreaChange): Imprint {
	return SwapTile.commit(
		imprint as unknown as SharedImprint,
		commitData as unknown as SharedAreaChange,
	) as unknown as Imprint
}

/**
 * Submit to server via BFF action
 */
export function submit(
	commitData: AreaChange,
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
