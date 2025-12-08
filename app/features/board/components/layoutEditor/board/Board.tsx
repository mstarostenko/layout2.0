/**
 * Main Board component
 * Displays the grid of cells and tiles with dynamic row management
 */

import { useMemo, useState } from "react"
import type { Board as BoardType, Cell, Row, Tile, TileArea } from "~/types/board"
import { BoardCell } from "./BoardCell"
import { BoardTile } from "./BoardTile"

interface BoardProps {
	board: BoardType
	tiles: Tile[]
	onTileResize?: (tileId: string, newSize: { width: number; height: number }) => void
	onInsertRow?: (afterRowId: string | null) => void
	onRemoveRow?: (rowId: string) => void
	hasPendingOperations?: boolean
	onUndo?: () => void
	onRedo?: () => void
	canUndo?: boolean
	canRedo?: boolean
}

export function Board({
	board,
	tiles,
	onTileResize,
	onInsertRow,
	onRemoveRow,
	hasPendingOperations,
	onUndo,
	onRedo,
	canUndo,
	canRedo,
}: BoardProps) {
	// Track which row's remove button is being hovered
	const [hoveredRemoveRowId, setHoveredRemoveRowId] = useState<string | null>(null)

	// Get tileAreas that are placed on this board
	// TileAreas are embedded in cells, so extract unique tileAreas from cells
	const placedTileAreas = useMemo(() => {
		const tileAreasMap = new Map<string, TileArea>()
		for (const cell of board.cells) {
			if (cell.tileArea !== null) {
				// Use tile ID as key to avoid duplicates (multi-cell tiles have same tileArea)
				tileAreasMap.set(cell.tileArea.tile.id, cell.tileArea)
			}
		}
		return Array.from(tileAreasMap.values())
	}, [board.cells])

	// Organize cells by row using stable Row IDs
	// Each row is sorted by x-coordinate for horizontal display
	const rowsData = useMemo(() => {
		// Sort rows by order field
		const sortedRows = [...board.rows].sort((a, b) => a.order - b.order)

		// For each row, get its cells sorted by x
		return sortedRows.map((row) => {
			const cellsInRow = board.cells
				.filter((cell) => cell.position.rowId === row.id)
				.sort((a, b) => a.position.x - b.position.x)

			return {
				row,
				cells: cellsInRow,
			}
		})
	}, [board.rows, board.cells])

	return (
		<div className="flex flex-col gap-4">
			{/* Header */}
			<div className="flex items-center justify-between">
				<div>
					<h2 className="font-bold text-2xl">Board</h2>
					<p className="text-gray-600 text-sm">
						{board.width} × {board.rows.length} grid • Version {board.version}
					</p>
				</div>
				<div className="flex items-center gap-4">
					{/* Undo/Redo Controls */}
					<div className="flex gap-2">
						<button
							type="button"
							onClick={onUndo}
							disabled={!canUndo}
							className="flex items-center gap-1 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white"
							title="Undo (Ctrl/Cmd+Z)"
						>
							↶ Undo
						</button>
						<button
							type="button"
							onClick={onRedo}
							disabled={!canRedo}
							className="flex items-center gap-1 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white"
							title="Redo (Ctrl/Cmd+Shift+Z)"
						>
							↷ Redo
						</button>
					</div>
					{/* Sync Indicator */}
					{hasPendingOperations && (
						<div className="flex items-center gap-2 text-blue-600 text-sm">
							<div className="h-2 w-2 animate-pulse rounded-full bg-blue-600" />
							Syncing...
						</div>
					)}
				</div>
			</div>

			{/* Board Grid with Row Management */}
			<div className="flex gap-4">
				{/* Row controls (left side) */}
				<div className="flex flex-col">
					{/* Insert at beginning button */}
					<div className="flex h-12 items-center">
						<button
							type="button"
							onClick={() => onInsertRow?.(null)}
							className="rounded border border-green-300 bg-green-50 px-2 py-1 text-green-700 text-xs transition-colors hover:bg-green-100"
							title="Insert row at beginning"
						>
							+ Insert
						</button>
					</div>

					{/* Row controls for each row */}
					{rowsData.map(({ row }) => (
						<div key={row.id} className="flex h-16 flex-col justify-center gap-1">
							<button
								type="button"
								onClick={() => onInsertRow?.(row.id)}
								className="rounded border border-green-300 bg-green-50 px-2 py-0.5 text-green-700 text-xs transition-colors hover:bg-green-100"
								title={`Insert row after row ${row.order}`}
							>
								+ Insert
							</button>
							<button
								type="button"
								onClick={() => onRemoveRow?.(row.id)}
								onMouseEnter={() => setHoveredRemoveRowId(row.id)}
								onMouseLeave={() => setHoveredRemoveRowId(null)}
								className="rounded border border-red-300 bg-red-50 px-2 py-0.5 text-red-700 text-xs transition-colors hover:bg-red-100"
								title={`Remove row ${row.order}`}
								disabled={board.rows.length <= 1}
							>
								− Remove
							</button>
						</div>
					))}
				</div>

				{/* Board Grid */}
				<div className="relative inline-block border-2 border-gray-400">
					{/* Grid cells */}
					<div className="relative">
						{rowsData.map(({ row, cells }) => (
							<div
								key={row.id}
								className="flex transition-all"
							>
								{cells.map((cell) => (
									<BoardCell
										key={`cell-${cell.position.x}-${cell.position.rowId}`}
										cell={cell}
										isRowHovered={hoveredRemoveRowId === row.id}
										onDrop={(_x, _y) => {
											// This would be triggered by dnd-kit
											// For now, just a placeholder
										}}
									/>
								))}
							</div>
						))}
					</div>

					{/* Tiles overlay */}
					<div className="pointer-events-none absolute inset-0">
						<div className="pointer-events-auto relative h-full w-full">
							{placedTileAreas.map((tileArea) => (
								<BoardTile
									key={tileArea.tile.id}
									tileArea={tileArea}
									board={board}
									onResize={(newSize) => {
										onTileResize?.(tileArea.tile.id, newSize)
									}}
								/>
							))}
						</div>
					</div>
				</div>
			</div>

			{/* Instructions */}
			<div className="rounded bg-gray-50 p-4 text-gray-600 text-sm">
				<p className="mb-2 font-semibold">How to use:</p>
				<ul className="list-inside list-disc space-y-1">
					<li>Drag tiles from the TileExplorer sidebar to empty cells on the board</li>
					<li>Click W+ or H+ buttons on tiles to change their size</li>
					<li>Drag tiles within the board to swap positions</li>
					<li>Use "+ Insert" buttons to add empty rows (at beginning or after specific row)</li>
					<li>Use "− Remove" buttons to delete rows (tiles will be moved back to pool)</li>
					<li>Hold a hotkey (to be implemented) while dragging to maintain tile sizes when swapping</li>
				</ul>
			</div>
		</div>
	)
}
