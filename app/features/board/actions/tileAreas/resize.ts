/**
 * RESIZE_TILE action
 */

import type { Imprint, Tile, Dimensions, Board } from "~/types/board"
import type { AreaChange } from "./diff"
import { DiffSource, dimensionsToSize } from "~/types/diff"
import { stripTypename } from "~/utils/diff"
import { ResizeTile } from "shared-board-actions"
import type {
	Imprint as SharedImprint,
	AreaChange as SharedAreaChange,
} from "shared-board-actions"

/**
 * Create RESIZE_TILE commit
 * @param imprint - Current imprint state
 * @param tileId - ID of tile to resize
 * @param newSize - New size dimensions
 * @returns AreaChange commit
 */
export function createCommit(imprint: Imprint, tileId: string, newSize: Dimensions): AreaChange {
	// Find tile on board
	const placedTile = imprint.board.cells.find((cell) => cell.tile?.id === tileId)?.tile

	if (!placedTile || !placedTile.position) {
		throw new Error(`Cannot resize tile: tile ${tileId} not found on board`)
	}

	const newAreaSize = dimensionsToSize(newSize.width, newSize.height)

	const change: AreaChange = {
		diff: [
			{
				tileId: placedTile.id,
				before: {
					position: { x: placedTile.position.x as number, rowId: placedTile.position.rowId },
					size: placedTile.size,
				},
				after: {
					position: { x: placedTile.position.x as number, rowId: placedTile.position.rowId },
					size: newAreaSize,
				},
			},
		],
		meta: {
			operationType: "RESIZE_TILE",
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
	const isValid = ResizeTile.canCommit(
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
	return ResizeTile.commit(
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
