# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a Forge 42 base-stack built on React Router v7 (framework mode) with Vite, featuring React 19 with React Compiler, TypeScript, TailwindCSS v4, and a Hono server. The stack is ESM-based and designed as a starting point for production-ready web applications.

## Development Commands

### Core Development
- `pnpm dev` - Start development server (default port 4280)
- `pnpm build` - Build for production (includes React Compiler on .tsx files)
- `pnpm start` - Start production server from `./build/server/index.js`
- `pnpm typecheck` - Run TypeScript type checking

### Testing
- `pnpm test` - Run all tests in headless browser mode
- `pnpm test:ui` - Run tests with Vitest UI
- `pnpm test:cov` - Run tests with coverage report

### Code Quality
- `pnpm check` - Run Biome linter and formatter checks
- `pnpm check:fix` - Auto-fix Biome issues
- `pnpm check:unused` - Check for unused code with Knip
- `pnpm check:unused:fix` - Auto-remove unused code
- `pnpm validate` - Run all checks: lint, typecheck, test, and unused code check

### Other
- `pnpm typegen` - Generate React Router type definitions (runs automatically after install)
- `pnpm cleanup` - Remove base-stack specific files (run once after forking)
- `pnpm execute` - Run TypeScript files with tsx

## Architecture

### Server Architecture (Hono)
The application uses Hono as the HTTP server via `react-router-hono-server`. Key configuration is in:
- **`app/server/index.ts`** - Main server entry point with middleware configuration
- **`app/server/context.ts`** - Global application context setup, including i18n and environment variables

The server context is accessed via `context.get(globalAppContext)` in loaders/actions and provides:
- `lang` - Current locale
- `t` - Translation function
- `env` - Server environment variables
- `clientEnv` - Subset of env vars safe for client
- `isProductionDeployment` - Boolean flag

To extend the server, modify the `configure()` function in `app/server/index.ts`.

### Internationalization (i18n)
Full server and client-side i18n with i18next:
- **Translations**: Stored in `/resources/locales/`
- **Configuration**: `app/localization/i18n.ts` (client) and `app/localization/i18n.server.ts` (server)
- **Resources**: Import mapping in `app/localization/resource.ts`
- **Route handler**: `app/routes/resource.locales.ts` handles client-side lazy loading
- **Language switching**: Set `lng` search parameter in URL or use `<LanguageSwitcher />` component
- **Server-side**: All translations loaded at once (see `entry.server.tsx:32-41`)
- **Client-side**: Translations fetched on-demand via HTTP backend

Add `handle = { i18n: "namespace" }` to routes that need specific translation namespaces.

### Environment Variables
Environment variables are managed with type-safety via Zod schemas:
- **Schema definition**: `app/env.server.ts` - Define all env vars here using Zod
- **Server access**: Use `getServerEnv()` - never access `process.env` directly
- **Client access**: Use `window.env` - populated via `root.tsx` loader
- **Client-safe vars**: Define in `getClientEnv()` in `app/env.server.ts` - never expose secrets

The app will fail at runtime if required env vars are missing or invalid.

### Entry Points
- **`app/entry.server.tsx`** - Server-side rendering with i18n hydration, handles bot detection and streaming
- **`app/entry.client.tsx`** - Client-side hydration with i18n initialization
- **`app/root.tsx`** - Root layout with error boundary, injects client env vars via window.env

### Routing
- Routes defined in `app/routes/` using React Router v7 file-based routing
- Type-safe route parameters via `Route.LoaderArgs`, `Route.ComponentProps`, etc.
- SEO routes included: `robots[.]txt.ts`, `sitemap-index[.]xml.ts`, `sitemap.$lang[.]xml.ts`

### Component Library
Reusable components in `app/library/`:
- Icon system with auto-generated spritesheet from `/resources/icons/` (see `vite.config.ts:32-38`)
- Language switcher component
- Link component with i18n support

Each library component has its own README with usage instructions.

### Styling
- TailwindCSS v4 configured via Vite plugin
- Main styles: `app/tailwind.css`
- Biome enforces sorted Tailwind classes (auto-fixable)

### Code Quality Standards
Biome configuration enforces:
- No direct `console` usage - must use biome-ignore comments
- No direct `process.env` access - use `getServerEnv()` instead
- Unused imports/variables are errors
- Line width: 120 characters
- Semicolons: as-needed, trailing commas: ES5
- Auto-organize imports on save

### Git Hooks (lefthook)
Pre-commit hook runs `pnpm check --fix` and auto-stages fixed files. Typecheck, tests, and unused code checks are currently commented out but can be enabled in `lefthook.yml`.

## Important Development Notes

### React Compiler
React Compiler (babel-plugin-react-compiler) is enabled only for production builds on `.tsx` files. This optimizes React component rendering automatically.

### Icon System
SVG icons placed in `/resources/icons/` are automatically compiled into a spritesheet at build time via `vite-plugin-icons-spritesheet`. Generated types are in `app/library/icon/icons/types.ts` (auto-generated, excluded from Biome checks).

### Testing
Tests use Vitest with browser mode (Playwright). Test files should be co-located with source files or in `/tests/`. Coverage reports only include `app/**` files.

### Package Manager
Must use pnpm >= 10.12.4 with Node >= 24.3.0. Some dependencies are restricted to build-only via `pnpm.onlyBuiltDependencies`.

### React Router v7
This project uses React Router v7 in framework mode with future flags enabled:
- `unstable_viteEnvironmentApi`
- `unstable_splitRouteModules`
- `unstable_optimizeDeps`
- `v8_middleware`

Type definitions are auto-generated via `pnpm typegen` after dependency installation.
