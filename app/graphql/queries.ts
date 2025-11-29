/**
 * GraphQL query and mutation strings for use with graphql-request
 * These are raw strings without the gql template tag (for server-side use)
 */

/**
 * Query to fetch imprint (board + pool) by ID
 * Returns the complete board state and available tile pool
 */
export const GET_IMPRINT_QUERY = `
  query GetImprint($id: ID!) {
    imprint(id: $id) {
      id
      board {
        id
        version
        width
        height
        cells {
          x
          y
          tile {
            id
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
        }
        updatedAt
        updatedBy
      }
      pool {
        id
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
    }
  }
`

/**
 * Mutation to apply a diff to the imprint
 * Handles all board modifications (place, resize, remove, swap)
 * Includes optimistic concurrency control via version number
 */
export const APPLY_DIFF_MUTATION = `
  mutation ApplyDiff($input: ApplyDiffInput!) {
    applyDiff(input: $input) {
      ok
      latestVersion
      latestImprint {
        id
        board {
          id
          version
          width
          height
          cells {
            x
            y
            tile {
              id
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
          }
          updatedAt
          updatedBy
        }
        pool {
          id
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
        operationType
      }
    }
  }
`
