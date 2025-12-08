/**
 * Shared board actions package
 * Exports apply and canApply functions for all board operations
 */

// Re-export types
export type {
	Board,
	Row,
	Cell,
	Tile,
	TileArea,
	Imprint,
	RowChange,
	RowChangeItem,
	RowTilePosition,
	AreaChange,
	AreaChangeItem,
	AreaState,
} from "./types"

// Re-export helpers
export { sizeToWidthHeight, findTileInImprint, createTileArea } from "./helpers"

// Row actions
export * as InsertRow from "./rows/insert"
export * as RemoveRow from "./rows/remove"

// Tile area actions
export * as PlaceTile from "./tileAreas/place"
export * as ResizeTile from "./tileAreas/resize"
export * as RemoveTile from "./tileAreas/remove"
export * as SwapTile from "./tileAreas/swap"
