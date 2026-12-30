# MSA Pakistan Portal

The member and officials portal for MSA Pakistan: membership applications and
cards, the member dashboard, and the official/admin portal for governance,
elections, plenary, NGA, NEF/NRF, finance, events and more.

## Stack

- **Client:** React 19, Vite 7, Tailwind CSS 4, shadcn/Radix UI, wouter (`client/`)
- **Server:** Express + tRPC 11 (`server/`, entry `server/_core/index.ts`, API in `server/routers.ts`)
- **Database:** MySQL via Drizzle ORM (`drizzle/`). Without `DATABASE_URL` the
  member store falls back to a JSON file (`.data/membership-store.json`).
- **Tests:** Vitest (`pnpm test`)

## Getting started

Requires Node 22+ and pnpm (run `corepack enable` once).

```bash
pnpm install
cp .env.example .env      # then fill in the values you need
pnpm dev                  # http://localhost:3000
```

On Windows you can double-click `start-portal.bat` instead: it installs the
packages if they are missing, starts the portal and opens it in your browser.
It is for local use on your own PC only, never for a public server.

For "Sign in with Google" in development, run the mock identity server in a
second terminal: `pnpm mock:oauth`.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Start the dev server with hot reload |
| `pnpm check` | Type-check the whole project |
| `pnpm test` | Run the test suite |
| `pnpm build` | Build the client (`dist/public`) and server bundle (`dist/index.js`) |
| `pnpm start` | Run the production build |
| `pnpm db:generate` | Write a migration after changing `drizzle/schema*.ts` |
| `pnpm db:migrate` | Apply migrations to `DATABASE_URL` |

## Configuration

All settings are environment variables; `.env.example` documents each one.
Production needs at least `DATABASE_URL`, `JWT_SECRET`, `ELECTION_SECRET`,
`PORTAL_BASE_URL`, SMTP settings and `SUPER_ADMIN_EMAIL`. Never commit `.env`.

## Deployment

- **Render:** `render.yaml` (Node runtime, health check `/health/live`).
- **Docker:** `Dockerfile` builds with pnpm and serves on port 3000.

## Documentation

Architecture, governance/bylaws mapping and audit reports live in `docs/`.
The Constitution & Bylaws PDFs are in the repository root.
