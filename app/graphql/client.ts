/**
 * Apollo Client setup for GraphQL communication
 * Configured for React Router v7 with SSR support
 */

import { ApolloClient, ApolloLink, from, HttpLink, InMemoryCache } from "@apollo/client"
import { onError } from "@apollo/client/link/error"

// Temporarily disabled for WebSocket subscriptions:
// import { GraphQLWsLink } from "@apollo/client/link/subscriptions"
// import { getMainDefinition } from "@apollo/client/utilities"
// import { createClient } from "graphql-ws"

/**
 * Get GraphQL endpoint URL from environment
 */
function getGraphQLEndpoint() {
	if (typeof window === "undefined") {
		// Server-side - use direct URL
		return "http://localhost:4280/graphql"
	}
	// Client-side - use relative URL (proxied by same server)
	return "/graphql"
}

/**
 * Get WebSocket endpoint URL for subscriptions
 * Note: WebSocket subscriptions are not yet implemented on the server
 */
function getWebSocketEndpoint() {
	if (typeof window === "undefined") {
		return "ws://localhost:4280/graphql"
	}
	return `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/graphql`
}

/**
 * Create HTTP link for queries and mutations
 */
const httpLink = new HttpLink({
	uri: getGraphQLEndpoint(),
	credentials: "include", // Include cookies for authentication
})

/**
 * Create WebSocket link for subscriptions (client-side only)
 * Temporarily disabled until WebSocket server is implemented
 */
// let wsLink: GraphQLWsLink | null = null

// TODO: Re-enable WebSocket support once server implements it
// if (typeof window !== "undefined") {
// 	const wsClient = createClient({
// 		url: getWebSocketEndpoint(),
// 		connectionParams: {
// 			// Add authentication tokens here if needed
// 		},
// 		// Reconnect on connection loss
// 		shouldRetry: () => true,
// 	})

// 	wsLink = new GraphQLWsLink(wsClient)
// }

/**
 * Split link to route operations based on type:
 * - Subscriptions go through WebSocket (when implemented)
 * - Queries and mutations go through HTTP
 *
 * Currently WebSocket is disabled, so all operations use HTTP
 */
const splitLink = httpLink
// const splitLink =
// 	typeof window !== "undefined" && wsLink
// 		? split(
// 				({ query }) => {
// 					const definition = getMainDefinition(query)
// 					return definition.kind === "OperationDefinition" && definition.operation === "subscription"
// 				},
// 				wsLink,
// 				httpLink
// 			)
// 		: httpLink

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
		link: from([errorLink, requestIdLink, splitLink]),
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
