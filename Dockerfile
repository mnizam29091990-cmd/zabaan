# syntax=docker/dockerfile:1
# Zabaan — 100% client-side app. No API keys, no .env, no database.

# ---- Build stage ----------------------------------------------------------
# The lockfile ships linux-x64 glibc binaries for Tailwind/LightningCSS, so the
# build runs on Debian amd64 (emulated automatically on Apple Silicon). The
# output is plain static files, so the runtime stage below is architecture-neutral.
FROM --platform=linux/amd64 node:22-bookworm-slim AS build
WORKDIR /app
ENV CI=true
RUN corepack enable && corepack prepare pnpm@10.26.1 --activate

COPY . .
RUN pnpm install --frozen-lockfile --filter workspace --filter "@workspace/zabaan..."

# Same scripts as package.json: typecheck, then the Vite production build.
ENV NODE_ENV=production BASE_PATH=/ PORT=3000
RUN pnpm --filter @workspace/zabaan run typecheck \
 && pnpm --filter @workspace/zabaan run build

# ---- Runtime stage --------------------------------------------------------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/artifacts/zabaan/dist/public ./dist/public
COPY --from=build /app/artifacts/zabaan/server/serve.mjs ./server/serve.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null || exit 1
CMD ["node", "server/serve.mjs"]
