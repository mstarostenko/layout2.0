/**
 * Component representing a single cell in the board grid
 */

import { useDroppable } from "@dnd-kit/core"
import type { Cell } from "~/types/board"

interface BoardCellProps {
	cell: Cell
	isDropTarget?: boolean
	onDrop?: (x: number, rowId: string) => void
	isRowHovered?: boolean
}

export function BoardCell({ cell, isDropTarget, onDrop, isRowHovered }: BoardCellProps) {
	const isEmpty = cell.tileArea === null

	const { setNodeRef, isOver } = useDroppable({
		id: `cell-${cell.position.x}-${cell.position.rowId}`,
		data: {
			type: "cell",
			x: cell.position.x,
			rowId: cell.position.rowId,
			isEmpty,
		},
		disabled: !isEmpty, // Can't drop on occupied cells
	})

	return (
		<div
			ref={setNodeRef}
			className={`h-[100px] w-[100px] border border-gray-300 transition-colors ${
				isRowHovered
					? "bg-red-100"
					: isEmpty ? "bg-gray-50" : "bg-transparent"
			}
        ${isDropTarget || isOver ? "border-2 border-blue-400 bg-blue-100" : ""}
      `}
			data-x={cell.position.x}
			data-row-id={cell.position.rowId}
			data-tile-id={cell.tileArea?.tile.id}
			role="button"
			tabIndex={0}
			onClick={() => {
				if (isEmpty && onDrop) {
					onDrop(cell.position.x, cell.position.rowId)
				}
			}}
			onKeyDown={(e) => {
				if ((e.key === "Enter" || e.key === " ") && isEmpty && onDrop) {
					e.preventDefault()
					onDrop(cell.position.x, cell.position.rowId)
				}
			}}
		>
			{/* Debug info - can be removed in production */}
			<div className="p-1 text-gray-400 text-xs">
				{cell.position.x},{cell.position.rowId.slice(-4)}
			</div>
		</div>
	)
}
