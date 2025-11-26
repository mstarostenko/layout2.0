/**
 * GraphQL queries, mutations, and subscriptions
 * These are typed operations that can be used with Apollo Client
 */

import { gql } from "@apollo/client"

// ====================
// Fragments
// ====================

export const POSITION_FRAGMENT = gql`
	fragment PositionFields on Position {
		x
		y
	}
`

export const DIMENSIONS_FRAGMENT = gql`
	fragment DimensionsFields on Dimensions {
		width
		height
	}
`

export const TILE_FRAGMENT = gql`
	fragment TileFields on Tile {
		id
		boardId
		position {
			...PositionFields
		}
		size {
			...DimensionsFields
		}
	}
	${POSITION_FRAGMENT}
	${DIMENSIONS_FRAGMENT}
`

export const CELL_FRAGMENT = gql`
	fragment CellFields on Cell {
		x
		y
		tile {
			...TileFields
		}
	}
	${TILE_FRAGMENT}
`

export const BOARD_FRAGMENT = gql`
	fragment BoardFields on Board {
		id
		version
		width
		height
		cells {
			...CellFields
		}
		updatedAt
		updatedBy
	}
	${CELL_FRAGMENT}
`

export const CONFLICT_INFO_FRAGMENT = gql`
	fragment ConflictInfoFields on ConflictInfo {
		expectedVersion
		actualVersion
		conflictingOperation
		updatedBy
	}
`

export const BOARD_OPERATION_RESULT_FRAGMENT = gql`
	fragment BoardOperationResultFields on BoardOperationResult {
		success
		board {
			...BoardFields
		}
		conflict {
			...ConflictInfoFields
		}
		appliedVersion
	}
	${BOARD_FRAGMENT}
	${CONFLICT_INFO_FRAGMENT}
`

// ====================
// Queries
// ====================

/**
 * Query to fetch imprint (board + pool) by ID
 */
export const GET_IMPRINT = gql`
	query GetImprint($id: ID!) {
		imprint(id: $id) {
			id
			board {
				...BoardFields
			}
			pool {
				...TileFields
			}
		}
	}
	${BOARD_FRAGMENT}
	${TILE_FRAGMENT}
`

// ====================
// Mutations
// ====================

/**
 * Mutation to place a tile from TileExplorer onto the board
 */
export const PLACE_TILE = gql`
	mutation PlaceTile($input: PlaceTileInput!) {
		placeTile(input: $input) {
			...BoardOperationResultFields
		}
	}
	${BOARD_OPERATION_RESULT_FRAGMENT}
`

/**
 * Mutation to resize a tile on the board
 */
export const RESIZE_TILE = gql`
	mutation ResizeTile($input: ResizeTileInput!) {
		resizeTile(input: $input) {
			...BoardOperationResultFields
		}
	}
	${BOARD_OPERATION_RESULT_FRAGMENT}
`

/**
 * Mutation to swap tiles on the board
 */
export const SWAP_TILES = gql`
	mutation SwapTiles($input: SwapTilesInput!) {
		swapTiles(input: $input) {
			...BoardOperationResultFields
		}
	}
	${BOARD_OPERATION_RESULT_FRAGMENT}
`

/**
 * Mutation to apply a diff to the imprint (new diff-based approach)
 */
export const APPLY_DIFF = gql`
	mutation ApplyDiff($input: ApplyDiffInput!) {
		applyDiff(input: $input) {
			ok
			latestVersion
			latestImprint {
				id
				board {
					...BoardFields
				}
				pool {
					...TileFields
				}
			}
			latestHistory {
				tileId
				before {
					boardId
					position {
						x
						y
					}
					size {
						width
						height
					}
				}
				after {
					boardId
					position {
						x
						y
					}
					size {
						width
						height
					}
				}
				timestamp
				operationType
			}
		}
	}
	${BOARD_FRAGMENT}
	${TILE_FRAGMENT}
`

// ====================
// Type-safe operation interfaces
// ====================

/**
 * Variables for GetImprint query
 */
export interface GetImprintVariables {
	id: string
}

/**
 * Variables for PlaceTile mutation
 */
export interface PlaceTileVariables {
	input: {
		boardId: string
		tileId: string
		position: {
			x: number
			y: number
		}
		expectedVersion: number
		clientRequestId: string
	}
}

/**
 * Variables for ResizeTile mutation
 */
export interface ResizeTileVariables {
	input: {
		boardId: string
		tileId: string
		newSize: {
			width: number
			height: number
		}
		expectedVersion: number
		clientRequestId: string
	}
}

/**
 * Variables for SwapTiles mutation
 */
export interface SwapTilesVariables {
	input: {
		boardId: string
		sourceTileId: string
		targetTileId: string
		maintainSizes: boolean
		expectedVersion: number
		clientRequestId: string
	}
}

/**
 * Variables for ApplyDiff mutation
 */
export interface ApplyDiffVariables {
	input: {
		imprintId: string
		version: number
		diff: {
			tileId: string
			before: any // JSON type (Partial<Tile> | null)
			after: any // JSON type (Partial<Tile> | null)
			timestamp: number
			operationType: string
		}
		clientRequestId: string
	}
}
