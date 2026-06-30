# @coleta/api

Fastify + Drizzle + PostgreSQL API for the **Catalog** slice (producers + localities) with composition
versioning (#26). Validation and DTOs come from `@coleta/contracts` (Zod); all composition math lives in
`@coleta/core` (pure) and is applied by the service inside a single transaction per command.

## Run

```bash
docker compose up -d                 # Postgres + MinIO (from the repo root)
pnpm --filter @coleta/api migrate    # apply migrations
pnpm --filter @coleta/api dev        # tsx watch — http://localhost:3000
```

`GET /health` → `{ "status": "ok" }`. In non-production, `GET /dev/context` echoes the injected
`company_id` + `roles` (handy for verifying dev-auth).

## Environment (`.env.example` at the repo root)

| Var               | Purpose                                                                 |
| ----------------- | ----------------------------------------------------------------------- |
| `PORT`            | API port (default 3000)                                                 |
| `NODE_ENV`        | `production` hides `/dev/context` and the dev routes                    |
| `DATABASE_URL`    | Postgres connection string (`postgres://coleta:coleta@localhost:5432/coleta`) |
| `DEV_COMPANY_ID`  | Tenant injected by **dev-auth** on every request (`req.company_id`)     |
| `DEV_ROLES`       | Comma-separated roles injected by dev-auth (`req.roles`)                |
| `MINIO_*`         | Object storage (reserved for a later slice)                            |

**dev-auth** (`src/plugins/dev-auth.ts`) is a stand-in for real authentication: an `onRequest` hook sets a
fixed `company_id` + `roles` from env so tenant-scoped handlers work before the auth slice exists. Tenant
and roles always come from the request context — never from the request payload.

## Database & migrations

Schema: `src/modules/catalog/schema.ts` (Drizzle) — `localities`, `locality_versions` (append-only
composition snapshots), `producers`. Ids are client-supplied **UUIDv7** (plain `uuid` columns, no DB
default). Every tenant-owned row carries an indexed `company_id`.

```bash
pnpm --filter @coleta/api db:generate   # regenerate SQL migrations from schema.ts (drizzle-kit)
pnpm --filter @coleta/api migrate       # apply migrations to DATABASE_URL
```

Migrations live in `migrations/` and are committed. `migrate` is also used by the integration tests
(against an ephemeral Testcontainers Postgres).

## HTTP surface (under `/v1/catalog`)

Commands (POST) — body validated by the matching command schema; the JSON body is the `commandResult`
(`accepted` / `duplicate` / `rejected`) returned with **HTTP 200** (a domain rejection is not an HTTP
error). Malformed input → 400.

```
create-producer  describe-producer  move-producer  set-producer-active
create-locality  describe-locality  set-locality-active
```

Queries (GET) — `producers`, `producer`, `localities`, `locality`. Keyset pagination (`cursor` + `limit`),
tenant-scoped. A missing detail (`producer` / `locality`) → 404.

## The routes seam (`hasRoutesReferencing`)

`setLocalityActive` hard-rejects archiving a locality that still has an active producer **or** that is
referenced by a collection route. Routes are a future slice, so `hasRoutesReferencing()` in
`src/modules/catalog/service.ts` is a **seam that currently returns `false`** with a `// TODO: routes slice`
marker. The active-producer gate already blocks archival today; when routes land, only that seam needs to
become real — the integration tests already exercise the gate so the seam is not forgotten.

## Tests

```bash
pnpm --filter @coleta/api test   # Vitest: health (inject) + schema/service/routes (Testcontainers Postgres)
```

Needs Docker for the integration suites (first run pulls `postgres:16-alpine`). The `health` suite is pure
in-process `fastify.inject` and needs no database.
