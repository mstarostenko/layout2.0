/**
 * Server-side GraphQL client using graphql-request
 * Used in loaders and actions to communicate with the NestJS API
 */

import { GraphQLClient } from "graphql-request"

// GraphQL endpoint for the NestJS API
const graphqlEndpoint = "http://localhost:4000/graphql"

// Create GraphQL client for server-side requests
export const graphqlClient = new GraphQLClient(graphqlEndpoint, {
	headers: {
		"Content-Type": "application/json",
	},
})

/**
 * Helper function for making GraphQL requests with error handling
 *
 * @param query - GraphQL query or mutation string
 * @param variables - Variables for the GraphQL operation
 * @returns Promise with the typed response data
 * @throws Error if the GraphQL request fails
 */
export async function graphqlRequest<T>(
	query: string,
	variables?: Record<string, unknown>,
): Promise<T> {
	try {
		return await graphqlClient.request<T>(query, variables)
	} catch (error) {
		// biome-ignore lint/suspicious/noConsole: Server-side logging for GraphQL errors
		console.error("GraphQL request failed:", error)
		throw error
	}
}
