/**
 * Helper functions for board operations
 */

import type { Imprint, Tile } from "./types"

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
 * Checks pool first, then board cells
 */
export function findTileInImprint(imprint: Imprint, tileId: string): Tile | undefined {
	// Check pool first
	const poolTile = imprint.pool.find((t) => t.id === tileId)
	if (poolTile) return poolTile

	// Check board cells
	const cell = imprint.board.cells.find((c) => c.tile?.id === tileId)
	return cell?.tile ?? undefined
}

/**
 * Create tile for pool (reset boardId and position to null)
 * Used when moving tiles from board to pool
 */
export function tileForPool(tile: Tile): Tile {
	return {
		...tile,
		boardId: null,
		position: null,
	}
}
