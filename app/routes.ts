import { type RouteConfig, route, index } from "@react-router/dev/routes"

export default [
	// Root route
	index("./routes/_index.tsx"),

	// Demo showcase with queue-based architecture
	route("demo", "./routes/demo.tsx"),
	route("demo/queue/todolist", "./routes/demo/queue/todolist.tsx"),
	route("demo/queue/board/:boardId", "./routes/demo/queue/board.$boardId.tsx"),

	// SEO routes
	route("robots.txt", "./routes/robots[.]txt.ts"),
	route("sitemap-index.xml", "./routes/sitemap-index[.]xml.ts"),
	route("sitemap/:lang.xml", "./routes/sitemap.$lang[.]xml.ts"),

	// Locale resources
	route("resource/locales", "./routes/resource.locales.ts"),
] satisfies RouteConfig
