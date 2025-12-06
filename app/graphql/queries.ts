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
        rows {
          id
          order
          createdAt
        }
        cells {
          x
          rowId
          tile {
            id
            boardId
            position {
              x
              rowId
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
          rowId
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
          rows {
            id
            order
            createdAt
          }
          cells {
            x
            rowId
            tile {
              id
              boardId
              position {
                x
                rowId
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
            rowId
          }
          size {
            width
            height
          }
        }
      }
      latestHistory {
        ... on TileDiff {
          tileId
          before {
            boardId
            position {
              x
              rowId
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
              rowId
            }
            size {
              width
              height
            }
          }
          operationType
        }
        ... on RowDiff {
          rowId
          before {
            order
          }
          after {
            order
          }
          operationType
        }
      }
    }
  }
`

/**
 * Query to fetch todo list by ID
 * Returns the complete list state with all items
 */
export const GET_TODO_LIST_QUERY = `
  query GetTodoList($id: ID!) {
    todoList(id: $id) {
      id
      version
      items {
        id
        listId
        text
        completed
        order
        createdAt
      }
      updatedAt
      updatedBy
    }
  }
`

/**
 * Query to fetch history for a todo list
 * Returns last 50 operations
 */
export const GET_TODO_LIST_HISTORY_QUERY = `
  query GetTodoListHistory($id: ID!) {
    todoListHistory(id: $id) {
      itemId
      before {
        text
        completed
        order
        createdAt
      }
      after {
        text
        completed
        order
        createdAt
      }
      operationType
    }
  }
`

/**
 * Mutation to apply a diff to the todo list
 * Handles all list modifications (add, toggle, edit, delete)
 * Includes optimistic concurrency control via version number
 */
export const APPLY_TODO_DIFF_MUTATION = `
  mutation ApplyTodoDiff($input: ApplyTodoDiffInput!) {
    applyTodoDiff(input: $input) {
      ok
      latestVersion
      latestList {
        id
        version
        items {
          id
          listId
          text
          completed
          order
          createdAt
        }
        updatedAt
        updatedBy
      }
      latestHistory {
        itemId
        before {
          text
          completed
          order
          createdAt
        }
        after {
          text
          completed
          order
          createdAt
        }
        operationType
      }
    }
  }
`
