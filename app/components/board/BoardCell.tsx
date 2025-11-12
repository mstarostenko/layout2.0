/**
 * Component representing a single cell in the board grid
 */

import type { Cell } from "~/types/board"

interface BoardCellProps {
	cell: Cell
	isDropTarget?: boolean
	onDrop?: (x: number, y: number) => void
}

export function BoardCell({ cell, isDropTarget, onDrop }: BoardCellProps) {
	const isEmpty = cell.tileId === null

	return (
		<div
			className={`h-[100px] w-[100px] border border-gray-300 transition-colors ${isEmpty ? "bg-gray-50" : "bg-transparent"}
        ${isDropTarget ? "border-2 border-blue-400 bg-blue-100" : ""}
      `}
			data-x={cell.x}
			data-y={cell.y}
			data-tile-id={cell.tileId}
			role="button"
			tabIndex={0}
			onClick={() => {
				if (isEmpty && onDrop) {
					onDrop(cell.x, cell.y)
				}
			}}
			onKeyDown={(e) => {
				if ((e.key === "Enter" || e.key === " ") && isEmpty && onDrop) {
					e.preventDefault()
					onDrop(cell.x, cell.y)
				}
			}}
		>
			{/* Debug info - can be removed in production */}
			<div className="p-1 text-gray-400 text-xs">
				{cell.x},{cell.y}
			</div>
		</div>
	)
}
