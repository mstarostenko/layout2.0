/**
 * Helper functions for board operations
 */

import type { Imprint, Tile, TileArea } from "./types"

/**
 * Convert TileAreaSize enum string to width/height dimensions
 */
export function sizeToWidthHeight(size: string): { width: 1 | 2 | 3; height: 1 | 2 | 3 } {
	const match = size.match(/w(\d)h(\d)/)
	if (!match) {
		throw new Error(`Invalid TileAreaSize: ${size}`)
	}
	return {
		width: Number.parseInt(match[1]) as 1 | 2 | 3,
		height: Number.parseInt(match[2]) as 1 | 2 | 3,
	}
}

/**
 * Find tile anywhere in imprint (pool or board)
 * Checks pool first, then board cells (in tileArea)
 */
export function findTileInImprint(imprint: Imprint, tileId: string): Tile | undefined {
	// Check pool first
	const poolTile = imprint.pool.find((t) => t.id === tileId)
	if (poolTile) return poolTile

	// Check board cells (now in tileArea)
	const cell = imprint.board.cells.find((c) => c.tileArea?.tile.id === tileId)
	return cell?.tileArea?.tile ?? undefined
}

/**
 * Create TileArea from tile and placement metadata
 * Used when placing tiles on board
 */
export function createTileArea(
	tile: Tile,
	position: { x: number; rowId: string },
	size: string,
): TileArea {
	return {
		position,
		size,
		tile,
	}
}
