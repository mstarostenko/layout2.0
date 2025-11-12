import { createHonoServer } from "react-router-hono-server/node"
import { i18next } from "remix-hono/i18next"
import i18nextOpts from "../localization/i18n.server"
import { getLoadContext } from "./context"
import { apolloServer, startApolloServer } from "./graphql/apollo"

// Start Apollo Server
await startApolloServer()

export default await createHonoServer({
	configure(server) {
		// i18next middleware
		server.use("*", i18next(i18nextOpts))

		// Apollo Server GraphQL endpoint
		server.post("/graphql", async (c) => {
			const body = await c.req.json()

			try {
				const result = await apolloServer.executeOperation(body, {
					contextValue: {
						userId: c.req.header("x-user-id") || "anonymous",
					},
				})

				if (result.body.kind === "single") {
					return c.json(result.body.singleResult)
				}

				// Handle incremental delivery (not typically used)
				return c.json({ errors: [{ message: "Incremental delivery not supported" }] })
			} catch (error) {
				// biome-ignore lint/suspicious/noConsole: Error logging
				console.error("GraphQL execution error:", error)
				return c.json(
					{
						errors: [{ message: "Internal server error" }],
					},
					500
				)
			}
		})

		// Apollo Sandbox landing page (for development)
		server.get("/graphql", async (c) => {
			// Get the base URL for the GraphQL endpoint
			const url = new URL(c.req.url)
			const baseUrl = `${url.protocol}//${url.host}`

			const landingPage = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Apollo Studio Sandbox</title>
</head>
<body style="margin: 0; overflow-x: hidden; overflow-y: hidden">
  <div id="embedded-sandbox" style="width: 100vw; height: 100vh"></div>
  <script src="https://embeddable-sandbox.cdn.apollographql.com/_latest/embeddable-sandbox.umd.production.min.js"></script>
  <script>
    new window.EmbeddedSandbox({
      target: '#embedded-sandbox',
      initialEndpoint: '${baseUrl}/graphql',
      includeCookies: true,
    });
  </script>
</body>
</html>
			`

			return c.html(landingPage)
		})
	},
	defaultLogger: false,
	getLoadContext,
})
