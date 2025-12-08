/**
 * PLACE_TILE action
 */

import type { Imprint, Position, Tile, Board } from "~/types/board"
import type { AreaChange } from "./diff"
import { DiffSource } from "~/types/diff"
import { stripTypename } from "~/utils/diff"
import { PlaceTile } from "shared-board-actions"
import type {
	Imprint as SharedImprint,
	AreaChange as SharedAreaChange,
} from "shared-board-actions"

/**
 * Create PLACE_TILE commit
 * @param imprint - Current imprint state
 * @param tileId - ID of tile to place from pool
 * @param position - Position to place tile at
 * @returns AreaChange commit
 *
 * Note: All tiles placed from pool start as 1x1 size (w1h1)
 */
export function createCommit(imprint: Imprint, tileId: string, position: Position): AreaChange {
	// Find tile in pool
	const tile = imprint.pool.find((t) => t.id === tileId)
	if (!tile) {
		throw new Error(`Cannot place tile: tile ${tileId} not found in pool`)
	}

	const change: AreaChange = {
		diff: [
			{
				tileId: tile.id,
				before: null,
				after: {
					position: {
						x: position.x as number,
						rowId: position.rowId,
					},
					size: "w1h1", // All tiles start as 1x1
				},
			},
		],
		meta: {
			operationType: "PLACE_TILE",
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
	const isValid = PlaceTile.canCommit(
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
	return PlaceTile.commit(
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
