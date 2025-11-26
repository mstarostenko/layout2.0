/**
 * Main Board component
 * Displays the grid of cells and tiles
 */

import { useMemo } from "react"
import type { Board as BoardType, Cell, Tile } from "~/types/board"
import { BoardCell } from "./BoardCell"
import { BoardTile } from "./BoardTile"

interface BoardProps {
	board: BoardType
	tiles: Tile[]
	onTileDrop?: (tileId: string, x: number, y: number) => void
	onTileResize?: (tileId: string, newSize: { width: number; height: number }) => void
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
	hasPendingOperations,
	onUndo,
	onRedo,
	canUndo,
	canRedo,
}: BoardProps) {
	// Get tiles that are placed on this board
	// Tiles are now embedded in cells, so extract unique tiles from cells
	const placedTiles = useMemo(() => {
		const tilesMap = new Map<string, Tile>()
		for (const cell of board.cells) {
			if (cell.tile !== null) {
				tilesMap.set(cell.tile.id, cell.tile)
			}
		}
		return Array.from(tilesMap.values())
	}, [board.cells])

	// Organize cells into rows for rendering
	const rows = useMemo(() => {
		const rowsArray: Cell[][] = []
		for (let y = 0; y < board.height; y++) {
			const row = board.cells.filter((cell) => cell.y === y).sort((a, b) => a.x - b.x)
			rowsArray.push(row)
		}
		return rowsArray
	}, [board.cells, board.height])

	return (
		<div className="flex flex-col gap-4">
			{/* Header */}
			<div className="flex items-center justify-between">
				<div>
					<h2 className="font-bold text-2xl">Board</h2>
					<p className="text-gray-600 text-sm">
						{board.width} × {board.height} grid • Version {board.version}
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

			{/* Board Grid */}
			<div className="relative inline-block border-2 border-gray-400">
				{/* Grid cells */}
				<div className="relative">
					{rows.map((row, rowIndex) => (
						<div key={`row-${rowIndex}`} className="flex">
							{row.map((cell) => (
								<BoardCell
									key={`cell-${cell.x}-${cell.y}`}
									cell={cell}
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
						{placedTiles.map((tile) => (
							<BoardTile
								key={tile.id}
								tile={tile}
								onResize={(newSize) => {
									onTileResize?.(tile.id, newSize)
								}}
							/>
						))}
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
					<li>Hold a hotkey (to be implemented) while dragging to maintain tile sizes when swapping</li>
				</ul>
			</div>
		</div>
	)
}
