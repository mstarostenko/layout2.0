/**
 * Component representing a single tile in the TileExplorer
 */

import { useDraggable } from "@dnd-kit/core"
import { CSS } from "@dnd-kit/utilities"
import type { Tile } from "~/types/board"
import { sizeToWidthHeight } from "~/types/diff"

interface TileItemProps {
	tile: Tile
	isDragging?: boolean
}

export function TileItem({ tile, isDragging: isDraggingProp }: TileItemProps) {
	const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
		id: tile.id,
		data: {
			type: "tile",
			tile,
		},
	})

	const style = {
		transform: CSS.Translate.toString(transform),
		opacity: isDragging ? 0.5 : 1,
	}

	return (
		<div
			ref={setNodeRef}
			style={style}
			className={`w-full cursor-grab rounded-lg border-2 border-gray-300 bg-white p-4 transition-all hover:border-blue-400 hover:shadow-md active:cursor-grabbing ${isDragging || isDraggingProp ? "scale-95 opacity-50" : ""}
      `}
			data-tile-id={tile.id}
			{...listeners}
			{...attributes}
			suppressHydrationWarning
		>
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-3">
					{/* Tile visual representation */}
					<div className="flex h-10 w-10 items-center justify-center rounded bg-blue-500 font-bold text-white">
						{tile.id.charAt(0)}
					</div>

					{/* Tile info */}
					<div>
						<div className="font-semibold text-gray-800">{tile.id}</div>
						<div className="text-gray-600 text-sm">
							Size: {sizeToWidthHeight(tile.size).width}×{sizeToWidthHeight(tile.size).height}
						</div>
					</div>
				</div>

				{/* Drag indicator */}
				<div className="text-gray-400">
					<svg
						className="h-5 w-5"
						fill="none"
						stroke="currentColor"
						viewBox="0 0 24 24"
						xmlns="http://www.w3.org/2000/svg"
					>
						<title>Drag</title>
						<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
					</svg>
				</div>
			</div>
		</div>
	)
}
