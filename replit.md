# Zabaan

An imported bilingual, voice-first construction agreement app. Preserve the existing Telugu/Tenglish and Hinglish flows and visual design.

## Web app

- The original app lives in `artifacts/zabaan` and is served at `/`.
- Install its dependencies with `pnpm install --filter @workspace/zabaan... --frozen-lockfile`.
- Run the managed workflow `artifacts/zabaan: web` to start the preview.
- Run its tests with `pnpm --filter @workspace/zabaan test`.
- Run its typecheck with `pnpm --filter @workspace/zabaan run typecheck`.
- Node.js 22 is selected in `.replit`, matching the app's documented runtime requirement.
- Original source is retained in `.migration-backup/` for comparison.
- This is a browser-only app: speech recognition/synthesis, deterministic agreement checks, SHA-256 proofs, and localStorage saved deals. No backend, accounts, API keys, or database are needed for current features.
- Saved deals stay in the browser that created them; they do not move automatically between domains or devices.
- Microphone access depends on the browser and embedding permissions. The original demos and custom text fallback remain available.
- TanStack Router is retained; TanStack Start SSR and Lovable-specific build/error-reporting hooks are not needed for this client-only app.
- API Server and Canvas are pre-existing workspace scaffolds, not dependencies of the web app.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Backend scaffold only: `DATABASE_URL` — Postgres connection string; not required by Zabaan

## Stack

- pnpm workspaces, Node.js 22, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

- Zabaan must stay 100% client-side: no API keys, login, database, or required env vars (user guardrail for the hackathon Docker build).
- Docker: `docker compose up --build` at repo root. Build stage is Debian amd64 because the lockfile only has linux-x64 glibc binaries for Tailwind/LightningCSS; runtime is node:22-alpine serving `dist/public` via zero-dependency `artifacts/zabaan/server/serve.mjs`.
- Zabaan's `vite.config.ts` defaults PORT=3000 and BASE_PATH=/ and loads `@replit/*` plugins only in Replit dev sessions.
- The SHA-256 payload keeps the raw ISO timestamp; IST formatting is display-only. Milestone payment status is outside the hashed payload.

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
