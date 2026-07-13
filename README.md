# coleta

Multi-tenant milk-collection system for dairies. This repository is a **pnpm + Turborepo monorepo**: three
apps (an API, an Admin Web SPA, and a React Native/Expo app) on top of shared, framework-agnostic packages.

The current codebase is a **walking skeleton**: the **Catalog** domain (producers + localities) is
implemented end-to-end — Zod contracts → Fastify API (with composition versioning #26) → typed SDK → Admin
Web → mobile — to exercise every layer and the toolchain. Authentication is real: a passwordless OTP login
issues an opaque session, and a per-company access-token JWT scopes every request (see
`apps/api/README.md` and `docs/adr/`).

## Layout

```
apps/
  api/        Fastify + Drizzle + PostgreSQL — the Catalog HTTP API (7 commands + 4 queries)
  web/        Admin Web — React + Vite SPA (TanStack Query, Zustand, Tailwind)
  mobile/     Expo + Expo Router app — minimal online thread (NativeWind, TanStack Query)
packages/
  contracts/  Zod schemas — the single source of truth for commands, queries and DTOs
  core/       Pure domain logic (no I/O) — locality composition versioning (#26)
  sdk/        Typed HTTP client over @coleta/contracts (used by web + mobile)
  tokens/     Design tokens + a Tailwind/NativeWind preset, derived from the prototype
  config/     Shared tsconfig / Biome / Vitest presets
```

See [CONTEXT.md](./CONTEXT.md) for the surface glossary (App, Admin Web, API) and
`docs/adr/` for the architecture decisions (monorepo shape, Fastify-over-NestJS, Zod single source).
[DESIGN.md](./DESIGN.md) is the machine-readable visual-identity spec (the
[`design.md`](https://github.com/google-labs-code/design.md) format) — the prose source of truth
that mirrors the `@coleta/tokens` values; lint it with `pnpm design:lint`.

## Prerequisites

- **Node 22** (the version is pinned in `.nvmrc` — run `nvm use`).
- **pnpm 10** (`corepack enable` or install pnpm 10.x).
- **Docker** — for local Postgres + MinIO and for the API's Testcontainers integration tests.

## Quickstart

```bash
nvm use
pnpm install
docker compose up -d          # Postgres (5432) + MinIO (9000/9001)
cp .env.example apps/api/.env  # or export the vars; see apps/api/README.md
pnpm --filter @coleta/api migrate   # apply the Drizzle migrations
pnpm --filter @coleta/api dev       # API on http://localhost:3000  (GET /health)
```

Then, in separate terminals:

```bash
pnpm --filter @coleta/web dev       # Admin Web (Vite dev server)
pnpm --filter @coleta/mobile start  # Expo dev server
```

The web and mobile apps read the API base URL from `VITE_API_URL` / `EXPO_PUBLIC_API_URL`
(default `http://localhost:3000`).

## Common scripts (root, via Turborepo)

| Command            | What it does                                             |
| ------------------ | ------------------------------------------------------- |
| `pnpm test`        | Run every package/app test suite (`turbo run test`)     |
| `pnpm typecheck`   | Type-check the whole workspace                          |
| `pnpm lint`        | Biome lint across the workspace                         |
| `pnpm check`       | `biome check .` (lint + format check)                   |
| `pnpm design:lint` | Lint [`DESIGN.md`](./DESIGN.md) with `@google/design.md` |

Per package/app: `pnpm --filter <name> <test|typecheck|lint|dev>`.

> **WSL2 note:** `biome ... --write` / `pnpm format` can OOM under WSL2. Prefer `biome check` (read-only)
> and fix formatting manually, or run the formatter outside WSL2.

## Testing

- Pure/unit tests (contracts, core, sdk, tokens, web, mobile) run with **Vitest** / **jest-expo** and need
  no services.
- The API has **Testcontainers** integration tests that start an ephemeral `postgres:16-alpine` — they need
  Docker available. The first run pulls the image (slower).

## Conventions

- The UI never exposes internal "version" state, nor raw coordinates (a located place shows
  "Localização definida", never lat/lng).
- The backend is **single-intent per command** — a multi-effect "Save" in the web is orchestrated by the
  client issuing several commands serially (see `apps/web/src/features/producers/diff.ts`).
- Project conversation is in pt-BR; all code (identifiers, comments, commits) is in English.
