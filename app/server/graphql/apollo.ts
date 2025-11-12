/**
 * Apollo Server setup for GraphQL API
 * Integrated with Hono server
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { ApolloServer } from "@apollo/server"
import { ApolloServerPluginLandingPageLocalDefault } from "@apollo/server/plugin/landingPage/default"
import { makeExecutableSchema } from "@graphql-tools/schema"
import { resolvers } from "./resolvers"
import { initializeStore } from "./store"

// Read GraphQL schema
const typeDefs = readFileSync(join(process.cwd(), "app/graphql/schema.graphql"), "utf-8")

// Create executable schema
const schema = makeExecutableSchema({
	typeDefs,
	resolvers,
})

// Create Apollo Server instance
export const apolloServer = new ApolloServer({
	schema,
	introspection: true, // Enable for development
	plugins: [
		// Install Apollo Sandbox landing page
		ApolloServerPluginLandingPageLocalDefault({
			embed: true,
			includeCookies: true,
		}),
	],
	formatError: (formattedError) => {
		// Log errors in development
		// biome-ignore lint/style/noProcessEnv: Needed for environment detection
		if (process.env.NODE_ENV !== "production") {
			// biome-ignore lint/suspicious/noConsole: Development logging
			console.error("GraphQL Error:", formattedError)
		}
		return formattedError
	},
})

// Initialize data store
initializeStore()

/**
 * Start Apollo Server
 */
export async function startApolloServer() {
	await apolloServer.start()
	// biome-ignore lint/suspicious/noConsole: Server startup logging
	console.log("🚀 Apollo Server started")
}
