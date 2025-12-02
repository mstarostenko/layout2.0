import { type RouteConfig, route, index } from "@react-router/dev/routes"

export default [
	// Root route
	index("./routes/_index.tsx"),

	// Demo showcase with nested routes
	route("demo", "./routes/demo.tsx"),
	route("demo/queue/todolist", "./routes/demo/queue/todolist.tsx"),
	route("demo/queue/board/:boardId", "./routes/demo/queue/board.$boardId.tsx"),

	// Approach 2: useOptimistic + Form Tag
	route("demo/use-opt/in-form/todolist", "./routes/demo/use-opt/in-form/todolist.tsx"),

	// Approach 3: useOptimistic + Event Handler
	route("demo/use-opt/handler/todolist", "./routes/demo/use-opt/handler/todolist.tsx"),
	route("demo/use-opt/handler/board/:boardId", "./routes/demo/use-opt/handler/board.$boardId.tsx"),

	// Approach 4: useOptimistic + Queue (Hybrid)
	route("demo/use-opt/queue/todolist", "./routes/demo/use-opt/queue/todolist.tsx"),

	// Other routes (add as needed)
	route("use-optimistic-queue/:boardId", "./routes/use-optimistic-queue.$boardId.tsx"),

	// SEO routes
	route("robots.txt", "./routes/robots[.]txt.ts"),
	route("sitemap-index.xml", "./routes/sitemap-index[.]xml.ts"),
	route("sitemap/:lang.xml", "./routes/sitemap.$lang[.]xml.ts"),

	// Locale resources
	route("resource/locales", "./routes/resource.locales.ts"),
] satisfies RouteConfig
