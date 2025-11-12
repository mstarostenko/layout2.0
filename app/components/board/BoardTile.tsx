/**
 * Component representing a tile on the board
 */

import type { Tile } from "~/types/board"

interface BoardTileProps {
	tile: Tile
	onResize?: (newSize: { width: number; height: number }) => void
	isResizing?: boolean
	isDragging?: boolean
}

export function BoardTile({ tile, onResize, isResizing, isDragging }: BoardTileProps) {
	if (!tile.position) return null

	const { width, height } = tile.size

	return (
		<div
			className="absolute flex cursor-move items-center justify-center rounded-lg border-2 border-blue-600 bg-blue-500 text-white transition-all hover:bg-blue-600"
			style={{
				left: `${tile.position.x * 100}px`,
				top: `${tile.position.y * 100}px`,
				width: `${width * 100}px`,
				height: `${height * 100}px`,
				opacity: isDragging ? 0.5 : 1,
				zIndex: isDragging ? 10 : 1,
			}}
			data-tile-id={tile.id}
		>
			<div className="flex flex-col items-center gap-1">
				<span className="font-bold text-lg">{tile.id}</span>
				<span className="text-xs opacity-75">
					{width}×{height}
				</span>
			</div>

			{/* Resize controls (simplified - would need proper UI) */}
			{onResize && (
				<div className="absolute right-1 bottom-1 flex gap-1">
					<button
						type="button"
						className="rounded bg-white px-1 text-blue-600 text-xs hover:bg-gray-100"
						onClick={(e) => {
							e.stopPropagation()
							// Cycle through sizes (simplified)
							const newWidth = width === 3 ? 1 : ((width + 1) as 1 | 2 | 3)
							onResize({ width: newWidth, height })
						}}
						disabled={isResizing}
					>
						W+
					</button>
					<button
						type="button"
						className="rounded bg-white px-1 text-blue-600 text-xs hover:bg-gray-100"
						onClick={(e) => {
							e.stopPropagation()
							const newHeight = height === 3 ? 1 : ((height + 1) as 1 | 2 | 3)
							onResize({ width, height: newHeight })
						}}
						disabled={isResizing}
					>
						H+
					</button>
				</div>
			)}
		</div>
	)
}
