/**
 * Types for board operations (mutations and their inputs)
 */

import type { Dimensions, Position } from "./board"

/**
 * Status of an operation in the queue
 */
export enum OperationStatus {
	PENDING = "PENDING",
	CONFIRMED = "CONFIRMED",
	FAILED = "FAILED",
}

/**
 * Base interface for all operation inputs
 */
interface BaseOperationInput {
	boardId: string
	expectedVersion: number // Client's known version for CAS
	clientRequestId: string // UUID for idempotency and ordering
	sequence: number // Client-side sequence number
}

/**
 * Input for placing a tile from TileExplorer onto the board
 */
export interface PlaceTileInput extends BaseOperationInput {
	tileId: string
	position: Position // Where to place the tile (top-left corner)
}

/**
 * Input for resizing a tile that's already on the board
 */
export interface ResizeTileInput extends BaseOperationInput {
	tileId: string
	newSize: Dimensions
}

/**
 * Input for swapping two tiles on the board
 */
export interface SwapTilesInput extends BaseOperationInput {
	sourceTileId: string
	targetTileId: string // Or target position if swapping with empty space
	maintainSizes: boolean // true = WITH_MAINTAINING_SIZE, false = WITHOUT
}

/**
 * Union type of all operation inputs
 */
export type OperationInput = PlaceTileInput | ResizeTileInput | SwapTilesInput

/**
 * Operation type discriminator
 */
export enum OperationType {
	PLACE_TILE = "PLACE_TILE",
	RESIZE_TILE = "RESIZE_TILE",
	SWAP_TILES = "SWAP_TILES",
}

/**
 * A tracked operation in the optimistic update queue
 */
export interface QueuedOperation {
	id: string // clientRequestId
	sequence: number // For ordering
	type: OperationType
	input: OperationInput
	status: OperationStatus
	timestamp: number // When operation was initiated
	retryCount: number // Number of retry attempts
}

/**
 * Response from a mutation
 */
export interface MutationResponse<T = unknown> {
	success: boolean
	data?: T
	error?: {
		code: string
		message: string
	}
	version: number // Server's version after operation
}
