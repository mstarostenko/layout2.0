/**
 * Component representing a tile on the board
 * Uses TileArea which contains position, size, and tile data
 */

import type { Board, TileArea } from "~/types/board"
import { sizeToWidthHeight } from "~/types/diff"

interface BoardTileProps {
	tileArea: TileArea
	board: Board
	onResize?: (newSize: { width: number; height: number }) => void
	isResizing?: boolean
	isDragging?: boolean
}

export function BoardTile({ tileArea, board, onResize, isResizing, isDragging }: BoardTileProps) {
	// Convert TileAreaSize string to dimensions
	const { width, height } = sizeToWidthHeight(tileArea.size)

	// Calculate y-position based on row order
	const sortedRows = [...board.rows].sort((a, b) => a.order - b.order)
	const rowIndex = sortedRows.findIndex((r) => r.id === tileArea.position.rowId)
	const topPosition = rowIndex >= 0 ? rowIndex * 100 : 0

	return (
		<div
			className="absolute flex cursor-move items-center justify-center rounded-lg border-2 border-blue-600 bg-blue-500 text-white transition-all hover:bg-blue-600"
			style={{
				left: `${tileArea.position.x * 100}px`,
				top: `${topPosition}px`,
				width: `${width * 100}px`,
				height: `${height * 100}px`,
				opacity: isDragging ? 0.5 : 1,
				zIndex: isDragging ? 10 : 1,
			}}
			data-tile-id={tileArea.tile.id}
		>
			<div className="flex flex-col items-center gap-1">
				<span className="font-bold text-lg">{tileArea.tile.title}</span>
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
