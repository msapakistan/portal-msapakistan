# MSAP Portal Docker image (§145)
# Multi-stage build: build -> production. Uses pnpm (the project's package
# manager, pinned in package.json "packageManager") so installs match the lockfile.

# ── Build Stage ──────────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app
RUN corepack enable

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# ── Production Stage ─────────────────────────────────────────
FROM node:22-alpine AS production

WORKDIR /app
RUN corepack enable

# Install production deps only (esbuild bundles server code with
# --packages=external, so runtime packages must be present).
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

# Built output: vite -> dist/public, esbuild -> dist/index.js
COPY --from=builder /app/dist ./dist
COPY drizzle/ ./drizzle/

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/health/live || exit 1

CMD ["node", "dist/index.js"]
