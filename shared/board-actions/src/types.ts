/**
 * Minimal type definitions for board-actions package
 * These are the types needed for apply logic
 */

export interface Row {
	id: string
	order: number
	createdAt: string
}

export interface TileArea {
	position: {
		x: number
		rowId: string
	}
	size: string // TileAreaSize enum as string
	tile: Tile
}

export interface Cell {
	position: {
		x: number
		rowId: string
	}
	tileArea: TileArea | null
}

export interface Tile {
	id: string
	title: string
}

export interface Board {
	id: string
	version: number
	width: number
	rows: Row[]
	cells: Cell[]
	updatedAt?: string
	updatedBy?: string
}

/**
 * Imprint - Aggregate root containing board and available tile pool
 * Represents the complete state for board operations:
 * - board: Current grid state with TileAreas (placement + tile data)
 * - pool: Pure Tile objects without placement metadata
 */
export interface Imprint {
	id: string
	board: Board
	pool: Tile[] // Pure tiles without position/size metadata
}

export interface RowTilePosition {
	tileId: string
	x: number
	size: string
}

export interface RowChangeItem {
	rowId: string
	before: { order: number; tiles?: RowTilePosition[] } | null
	after: { order: number; tiles?: RowTilePosition[] } | null
}

export interface RowChange {
	diff: RowChangeItem[]
	meta: {
		operationType: "INSERT_ROW" | "REMOVE_ROW"
		source: string
	}
}

export interface AreaState {
	position: {
		x: number
		rowId: string
	}
	size: string // TileAreaSize enum
}

export interface AreaChangeItem {
	tileId: string
	before: AreaState | null
	after: AreaState | null
}

export interface AreaChange {
	diff: AreaChangeItem[]
	meta: {
		operationType: "PLACE_TILE" | "RESIZE_TILE" | "REMOVE_TILE" | "SWAP_TILE"
		source: string
	}
}
