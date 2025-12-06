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
	const isEmpty = cell.tile === null

	const { setNodeRef, isOver } = useDroppable({
		id: `cell-${cell.x}-${cell.rowId}`,
		data: {
			type: "cell",
			x: cell.x,
			rowId: cell.rowId,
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
			data-x={cell.x}
			data-row-id={cell.rowId}
			data-tile-id={cell.tile?.id}
			role="button"
			tabIndex={0}
			onClick={() => {
				if (isEmpty && onDrop) {
					onDrop(cell.x, cell.rowId)
				}
			}}
			onKeyDown={(e) => {
				if ((e.key === "Enter" || e.key === " ") && isEmpty && onDrop) {
					e.preventDefault()
					onDrop(cell.x, cell.rowId)
				}
			}}
		>
			{/* Debug info - can be removed in production */}
			<div className="p-1 text-gray-400 text-xs">
				{cell.x},{cell.rowId.slice(-4)}
			</div>
		</div>
	)
}
