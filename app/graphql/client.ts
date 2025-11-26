/**
 * Apollo Client setup for GraphQL communication
 * Configured for React Router v7 with SSR support
 */

import { ApolloClient, ApolloLink, from, HttpLink, InMemoryCache } from "@apollo/client"
import { onError } from "@apollo/client/link/error"

/**
 * Get GraphQL endpoint URL from environment
 */
function getGraphQLEndpoint() {
	// Both server-side and client-side use the standalone NestJS API
	return "http://localhost:4000/graphql"
}

/**
 * Create HTTP link for queries and mutations
 */
const httpLink = new HttpLink({
	uri: getGraphQLEndpoint(),
	credentials: "include", // Include cookies for authentication
})

/**
 * Request ID middleware for operation tracking
 * Adds client request metadata to all operations
 */
const requestIdLink = new ApolloLink((operation, forward) => {
	// Add custom headers or context for tracking
	operation.setContext(({ headers = {} }) => ({
		headers: {
			...headers,
			"x-request-timestamp": Date.now().toString(),
		},
	}))
	return forward(operation)
})

/**
 * Error handling middleware
 */
const errorLink = onError((errorResponse) => {
	const { graphQLErrors, networkError, operation } = errorResponse as {
		graphQLErrors?: unknown[]
		networkError?: Error
		operation: { operationName: string }
	}

	if (graphQLErrors) {
		// biome-ignore lint/suspicious/noConsole: Development debugging
		console.error(`GraphQL Errors in ${operation.operationName}:`, graphQLErrors)
	}
	if (networkError) {
		// biome-ignore lint/suspicious/noConsole: Development debugging
		console.error(`Network Error in ${operation.operationName}:`, networkError)
	}
})

/**
 * Configure Apollo Cache with type policies
 */
const cache = new InMemoryCache({
	typePolicies: {
		Board: {
			keyFields: ["id"],
			fields: {
				// Merge strategy for cells array
				cells: {
					merge(_existing, incoming) {
						return incoming
					},
				},
			},
		},
		Tile: {
			keyFields: ["id"],
		},
		// Cache policy for optimistic updates
		Query: {
			fields: {
				board: {
					read(existing, { args, toReference }) {
						return existing || toReference({ __typename: "Board", id: args?.id })
					},
				},
			},
		},
	},
})

/**
 * Create Apollo Client instance
 * Use this in your React components via ApolloProvider
 */
export function createApolloClient() {
	return new ApolloClient({
		link: from([errorLink, requestIdLink, httpLink]),
		cache,
		// Enable SSR mode on server
		ssrMode: typeof window === "undefined",
		// Disable force fetch on server to use cache
		defaultOptions: {
			watchQuery: {
				fetchPolicy: "cache-and-network",
			},
			query: {
				fetchPolicy: typeof window === "undefined" ? "cache-first" : "network-only",
			},
			mutate: {
				// Optimistic mutations enabled by default
				errorPolicy: "all",
			},
		},
	})
}

/**
 * Singleton client instance for client-side
 * Server-side creates new instances per request
 */
let apolloClient: ReturnType<typeof createApolloClient> | null = null

export function getApolloClient() {
	if (typeof window === "undefined") {
		// Server: always create new client
		return createApolloClient()
	}

	// Client: reuse existing client
	if (!apolloClient) {
		apolloClient = createApolloClient()
	}

	return apolloClient
}
