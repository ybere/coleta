# @coleta/api

Fastify + Drizzle + PostgreSQL API for the **Catalog** slice (producers + localities) and the **Routes**
slice (collection routes), both with composition versioning (#26). Validation and DTOs come from
`@coleta/contracts` (Zod); all composition math lives in `@coleta/core` (pure) and is applied by the
service inside a single transaction per command.

## Run

```bash
docker compose up -d                 # Postgres + MinIO (from the repo root)
pnpm --filter @coleta/api migrate    # apply migrations
pnpm --filter @coleta/api dev        # tsx watch — http://localhost:3000
```

`GET /health` → `{ "status": "ok" }`.

The `dev`, `start` and `migrate` scripts auto-load the repo-root `.env` (`--env-file-if-exists=../../.env`),
so no manual `export` is needed. A variable already set in the shell (or by CI/production) wins over the
file, and a missing `.env` is a no-op. The `test` script does NOT load it — the integration suites connect to
an ephemeral Testcontainers Postgres, whose connection options are passed explicitly. The same root `.env` also
feeds the web (Vite) and mobile (Expo) apps, which each expose only their `VITE_`/`EXPO_PUBLIC_`-prefixed vars.

## Environment (`.env.example` at the repo root)

| Var                 | Purpose                                                                              |
| ------------------- | ------------------------------------------------------------------------------------ |
| `PORT`              | API port (default 3000)                                                              |
| `NODE_ENV`          | `production` disables the dev OTP-in-the-log messaging stub and the `000000` dev master code (ADR-0006) |
| `POSTGRES_*`        | `HOST` `PORT` `USER` `PASSWORD` `DB` — the connection options                         |
| `AUTH_HASH_SECRET` | HKDF root for the stored-hash pepper (sessions, OTP codes, invites) — at least 32 characters |
| `AUTH_JWT_KEYS` | Ed25519 signing keys as a JWK Set — generate with `pnpm --filter @coleta/api keys:generate` |
| `AUTH_JWT_ACTIVE_KID` | Which key in the set signs; the others keep verifying, which is what makes rotation seamless |
| `CORS_ORIGINS`      | Comma-separated browser allowlist (bare origins). Required in production             |
| `TRUST_PROXY`       | `true` only behind a known proxy, so `req.ip` is the real client (default `false`)   |

The config validates what the API actually uses, and nothing else — the `MINIO_*` vars in the root `.env`
are read by `docker-compose.yml` today and will be declared here by the slice that first uploads a file.

There is **no `DATABASE_URL`**. The five `POSTGRES_*` vars are the single source of truth: `docker-compose.yml`
provisions the container from `USER`/`PASSWORD`/`DB`/`PORT` (falling back to the same defaults when `.env` is
absent), and `src/config.ts` maps all five onto the connection **options** object that postgres-js takes
directly. No connection string is ever assembled, so credentials need no escaping and nothing can drift out of
sync. `createDb`/`runMigrations` take those options as a parameter — which is how the integration tests point
them at their Testcontainers database.

## Authentication

`src/plugins/auth.ts` decorates the app with `requireSession` (cross-company, authenticated by the opaque
session token in the cookie or a Bearer header) and `requireCompanyScope` / `requireRole` (company-scoped,
authenticated by the signed access-token JWT). The tenant and roles always come from the verified token —
never from the request payload. See ADR-0004 (why the session is opaque and the access token is a JWT) and
ADR-0005 (the cookie/Bearer split).

To call a guarded route locally, walk the real login flow (no SMS provider is needed):

1. Seed a `user` + a `membership` for a company (the schemas in `src/modules/identity`).
2. `POST /v1/auth/request-otp` with the phone.
3. `POST /v1/auth/confirm-otp` with the fixed dev master code `000000` — returns a session (cookie on
   web, `session_token` on native). The messaging stub still prints the real code to the API log as a
   debug aid, and that code works too.
4. `POST /v1/auth/issue-access-token` with `{ company_id }` on that session — returns the access token.
5. Send it as `Authorization: Bearer <access_token>` on `/v1/catalog/*` and `/v1/routes/*`.

Catalog commands (POST) require the `admin` role; queries (GET) are open to any member of the company,
because the driver reads the catalog. Routes endpoints — commands AND queries — are all admin-only (see
below). There is no production mode until the real messaging provider lands:
`start()` wires the OTP-in-the-log stub and mounts `devAuthModule` (the `000000` master code) only
outside production — in production login answers `messaging_unavailable` and only a really delivered
code could ever confirm (ADR-0006).

## Database & migrations

Schema: `src/modules/catalog/schema.ts` (Drizzle) — `localities`, `locality_versions` (append-only
composition snapshots), `producers` — and `src/modules/routes/schema.ts` — `routes`, `route_versions`
(same append-only mirror), `route_quality_tests`. Ids are client-supplied **UUIDv7** (plain `uuid`
columns, no DB default). Every tenant-owned row carries an indexed `company_id`.

```bash
pnpm --filter @coleta/api db:generate   # regenerate SQL migrations from schema.ts (drizzle-kit)
pnpm --filter @coleta/api migrate       # apply migrations to the POSTGRES_* database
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

## HTTP surface (under `/v1/routes`)

**Every routes endpoint — commands AND queries — is admin-only** (`requireCompanyScope` + `requireRole('admin')`):
the driver never reads the route model over HTTP; the future sync pull will deliver the resolved roster
snapshot to the app instead. Commands follow the same `commandResult` contract as catalog (HTTP 200 even on
a domain rejection; malformed input → 400). Only composition changes create a `route_versions` row (#26):

```
create              VERSIONS — inserts the route and mints the implicit v1 ('init') from locality_ids
describe            never versions — attribute patch (name, weekday, drivers); composition untouched
compose-localities  VERSIONS — target-set diff ('compose'); a target equal to the current set is accepted WITHOUT a new version
configure-quality   never versions — replaces the whole quality-test set
```

Queries (GET) — `list`, `editor`, `model`, `changelog`, `roster`. A missing route → 404. The changelog is
**derived at read time** by diffing consecutive `route_versions` (init/add/remove items) — there is no event
table. `roster?route_id=…&date=…` resolves the route's CURRENT composition to its active producers: it is
the future **Coleta run-start snapshot source** — a run will freeze its own copy rather than re-query it.

## The routes gate (`hasRoutesReferencing`)

`setLocalityActive` hard-rejects archiving a locality that still has an active producer **or** that is
referenced by a collection route. The seam that returned `false` before the routes slice is now real:
`hasRoutesReferencing()` in `src/modules/catalog/service.ts` matches the locality against the **current**
version of every route in the tenant (`rejected('locality is referenced by routes')`). A locality that only
appears in past versions can be archived once its producers are inactive.

## Tests

```bash
pnpm --filter @coleta/api test   # Vitest: health (inject) + schema/service/routes (Testcontainers Postgres)
```

Needs Docker for the integration suites (first run pulls `postgres:16-alpine`). The `health` suite is pure
in-process `fastify.inject` and needs no database.
