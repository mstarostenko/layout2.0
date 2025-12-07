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
          position {
            x
            rowId
          }
          tile {
            id
            boardId
            position {
              x
              rowId
            }
            size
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
        size
      }
    }
  }
`

/**
 * Mutation to apply section changes (INSERT_SECTION | REMOVE_SECTION)
 * Uses batch format with transaction semantics
 */
export const APPLY_SECTION_CHANGES_MUTATION = `
  mutation ApplySectionChanges($input: ApplySectionChangesInput!) {
    applySectionChanges(input: $input) {
      data {
        id
        board {
          id
          version
          history {
            __typename
          }
          width
          rows {
            id
            order
            createdAt
          }
          cells {
            position {
              x
              rowId
            }
            tile {
              id
              boardId
              position {
                x
                rowId
              }
              size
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
          size
        }
      }
      problems {
        message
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
              position {
                x
                rowId
              }
              tile {
                id
                boardId
                position {
                  x
                  rowId
                }
                size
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
            size
          }
        }
      }
    }
  }
`

/**
 * Mutation to apply row changes (INSERT_ROW | REMOVE_ROW)
 * Uses batch format with transaction semantics
 */
export const APPLY_ROW_CHANGES_MUTATION = `
  mutation ApplyRowChanges($input: ApplyRowChangesInput!) {
    applyRowChanges(input: $input) {
      data {
        id
        board {
          id
          version
          history {
            __typename
          }
          width
          rows {
            id
            order
            createdAt
          }
          cells {
            position {
              x
              rowId
            }
            tile {
              id
              boardId
              position {
                x
                rowId
              }
              size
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
          size
        }
      }
      problems {
        message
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
              position {
                x
                rowId
              }
              tile {
                id
                boardId
                position {
                  x
                  rowId
                }
                size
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
            size
          }
        }
      }
    }
  }
`

/**
 * Mutation to apply area changes (PLACE_TILE | RESIZE_TILE | REMOVE_TILE | SWAP_TILE)
 * Uses batch format with transaction semantics
 */
export const APPLY_AREA_CHANGES_MUTATION = `
  mutation ApplyAreaChanges($input: ApplyAreaChangesInput!) {
    applyAreaChanges(input: $input) {
      data {
        id
        board {
          id
          version
          history {
            __typename
          }
          width
          rows {
            id
            order
            createdAt
          }
          cells {
            position {
              x
              rowId
            }
            tile {
              id
              boardId
              position {
                x
                rowId
              }
              size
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
          size
        }
      }
      problems {
        message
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
              position {
                x
                rowId
              }
              tile {
                id
                boardId
                position {
                  x
                  rowId
                }
                size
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
            size
          }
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
