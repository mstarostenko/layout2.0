/**
 * TileExplorer sidebar component
 * Shows available tiles that can be dragged onto the board
 */

import type { Tile } from "~/types/board"
import { TileItem } from "./TileItem"

interface TileExplorerProps {
	tiles: Tile[]
	loading?: boolean
}

export function TileExplorer({ tiles, loading }: TileExplorerProps) {
	// Tiles passed to TileExplorer are already filtered pool tiles
	// (filtering happens in useBoard hook - tiles not in board cells)
	const availableTiles = tiles

	return (
		<div className="flex h-full w-80 flex-col border-gray-300 border-r-2 bg-gray-100">
			{/* Header */}
			<div className="border-gray-300 border-b-2 bg-white p-4">
				<h2 className="font-bold text-gray-800 text-xl">Tile Explorer</h2>
				<p className="mt-1 text-gray-600 text-sm">
					{availableTiles.length} tile{availableTiles.length !== 1 ? "s" : ""} available
				</p>
			</div>

			{/* Tiles list */}
			<div className="flex-1 overflow-y-auto p-4">
				{loading && (
					<div className="flex items-center justify-center py-8">
						<div className="text-gray-600">Loading tiles...</div>
					</div>
				)}

				{!loading && availableTiles.length === 0 && (
					<div className="py-8 text-center text-gray-500">
						<p className="mb-2">No tiles available</p>
						<p className="text-sm">All tiles have been placed on the board</p>
					</div>
				)}

				{!loading && availableTiles.length > 0 && (
					<div className="space-y-3">
						{availableTiles.map((tile) => (
							<TileItem key={tile.id} tile={tile} />
						))}
					</div>
				)}
			</div>

			{/* Instructions */}
			<div className="border-gray-300 border-t-2 bg-white p-4">
				<p className="text-gray-600 text-xs">
					<strong>Tip:</strong> Drag a tile onto the board to place it. All tiles start as 1×1 and can be resized after
					placement.
				</p>
			</div>
		</div>
	)
}
