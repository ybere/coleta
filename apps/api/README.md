# @coleta/api

Fastify + Drizzle + PostgreSQL API for the **Catalog** slice (producers + localities), the **Routes**
slice (collection routes) — both with composition versioning (#26) — and the **Collection** slice (runs
and the append-only ledger). Validation and DTOs come from `@coleta/contracts` (Zod); all composition
and projection math lives in `@coleta/core` (pure) and is applied by the service inside a single
transaction per command.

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
| `MINIO_*`           | `ENDPOINT` `ACCESS_KEY` `SECRET_KEY` `BUCKET` (+ `REGION`, `FORCE_PATH_STYLE` defaults) — the object store the media lane uploads through |
| `LOG_LEVEL`         | Defaults to `info`; only an explicit `silent` turns the log off                       |

The config validates what the API actually uses, and nothing else — the `MINIO_*` vars became required
when the media slice started uploading through them, so a missing bucket is a boot failure rather than a
first-upload one.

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

1. `pnpm --filter @coleta/api seed "<company>" +55 <number> "<admin name>"` — the first company and its
   first admin (the schemas in `src/modules/identity`).
2. `POST /v1/auth/otp` with the phone → **202**.
3. `POST /v1/auth/otp/confirm` with the fixed dev master code `000000` → **201** with a session. Send
   `x-client-type: native` to get `session_token` in the BODY; without that header the API treats you as
   the web and puts it in an httpOnly cookie scoped to `/v1/auth` (ADR-0005). The messaging stub also
   prints the real code to the API log, and that code works too.
4. `POST /v1/auth/access-tokens` with `{ company_id }` on that session — returns the access token.
5. Send it as `Authorization: Bearer <access_token>` on `/v1/catalog/*`, `/v1/routes/*` and
   `/v1/collection/*`. **The roles are IN the token**: granting a role
   (`PUT /v1/access/members/{id}/roles`) requires re-issuing it.

`apps/api/scripts/smoke-collection.sh` walks exactly this flow with `curl` and then the whole collection
story, asserting the numbers at every step.

Catalog writes require the `admin` role; reads are open to any member of the company, because the driver
reads the catalog. Routes endpoints — writes AND reads — are all admin-only (see below). There is no
production mode until the real messaging provider lands:
`start()` wires the OTP-in-the-log stub and mounts `devAuthModule` (the `000000` master code) only
outside production — in production login answers `messaging unavailable` and only a really delivered
code could ever confirm (ADR-0006).

## Database & migrations

Schema: `src/modules/catalog/schema.ts` (Drizzle) — `localities`, `locality_versions` (append-only
composition snapshots), `producers`; `src/modules/routes/schema.ts` — `routes`, `route_versions`
(same append-only mirror), `route_quality_tests`; and `src/modules/collection/schema.ts` — `runs`,
`run_snapshot_producers` (the roster frozen at start) and `collection_events` (the append-only ledger).
Ids are client-supplied **UUIDv7** (plain `uuid` columns, no DB default). Every tenant-owned row carries
an indexed `company_id`.

```bash
pnpm --filter @coleta/api db:generate   # regenerate SQL migrations from schema.ts (drizzle-kit)
pnpm --filter @coleta/api migrate       # apply migrations to the POSTGRES_* database
```

Migrations live in `migrations/` and are committed. `migrate` is also used by the integration tests
(against an ephemeral Testcontainers Postgres).

## HTTP surface

The API is **resource-oriented** (ADR-0008): `POST` creates, `PATCH` edits the attributes that do NOT
version the composition, and `PUT` on a sub-resource states the desired end state for the parts that DO.
Creation is idempotent because the client mints the uuidv7 and it IS the resource id — re-posting it
answers **200** with the existing resource, never 409. Every failure leaves as RFC 9457
`application/problem+json` with a stable `code`; malformed input → 400.

### `/v1/catalog` — writes are admin, reads are any member

```
POST   /producers                   201/200  create (versions the destination locality when active)
PATCH  /producers/{id}              200      attributes only — never versions
PUT    /producers/{id}/locality     200      VERSIONS origin and destination (only if the producer is active)
PUT    /producers/{id}/active       200      archive / restore
POST   /localities                  201/200  genesis (v1, empty composition)
PATCH  /localities/{id}             200      attributes only — never versions
PUT    /localities/{id}/active      200      archive — 409 while it has active producers or a route references it
GET    /producers  /producers/{id}  /localities  /localities/{id}
```

### `/v1/routes` — every endpoint is admin-only

`requireCompanyScope` + `requireRole('admin')`: the driver never reads the route model over HTTP; the
future sync pull delivers the resolved roster to the app instead. Only composition changes create a
`route_versions` row (#26).

```
POST   /                     201/200  inserts the route and mints the implicit v1 ('init') from locality_ids
PATCH  /{id}                 200      attributes (name, weekday, drivers) — composition untouched
PUT    /{id}/localities      200      VERSIONS — target-set diff; a target equal to the current set makes no version
PUT    /{id}/quality         200      replaces the whole quality-test set — never versions
GET    /form-options  /  /{id}  /{id}/changelog  /{id}/roster
```

The changelog is **derived at read time** by diffing consecutive `route_versions` (init/add/remove
items) — there is no event table. `/{id}/roster` resolves the route's CURRENT composition to its active
producers, and is the **same `resolveRoster` a Collection run calls to freeze its own snapshot**, so the
two can never disagree.

### `/v1/collection` — field writes are the driver's, reconciliation and every read are the admin's

The ledger is append-only: nothing here updates a measurement. See
[`docs/contracts/coleta.md`](../../docs/contracts/coleta.md) for the model, and
`scripts/smoke-collection.sh` for a runnable end-to-end walk.

```
POST /runs                             201/200  starts a run and FREEZES the route's roster (driver)
POST /runs/{id}/entries                201/200  one measurement for a snapshot producer; 0 is a value (driver)
POST /runs/{id}/loose-entries          201/200  a collection outside the snapshot, liters > 0 (driver)
POST /runs/{id}/finalization           200      hard for the app only — a late entry is still accepted (driver|admin)
POST /runs/{id}/reopening              200      re-enables driver entry; KEEPS finalized_at (admin)
PUT  /runs/{id}/delivery               200      the optional delivery at the dairy (driver|admin)

POST /entries/{id}/corrections         201/200  a NEW event superseding that entry; liters 0 is the delete (admin)
POST /resolutions                      201/200  closes a (producer, date) conflict; belongs to no run (admin)
POST /loose-entries/{id}/resolution    201/200  link | discard (admin)

GET  /conflicts        {items[], next_cursor, pending_total}                     (admin)
GET  /loose-entries    {items[], next_cursor, pending_total, pending_liters}     (admin)
GET  /runs?date=&route_id=&status=     the day list                              (admin)
GET  /runs/{id}                        the run detail                            (admin)
```

Every write **addressed to** a run answers with the **run detail**, so no client needs a follow-up read.
The path decides, not where the row lands: a loose-collection decision writes an event that DOES carry a
`run_id`, but it is addressed to `/loose-entries/{id}`, so it answers the queue. Both resolutions answer
**the queue they just changed**. In a correction the **path**
names the entry being superseded and the **body** names the new event — swapping them compiles, so the
direction is pinned by `test/collection-http.test.ts`.

## The routes gate (`hasRoutesReferencing`)

`setLocalityActive` hard-rejects archiving a locality that still has an active producer **or** that is
referenced by a collection route. The seam that returned `false` before the routes slice is now real:
`hasRoutesReferencing()` in `src/modules/catalog/service.ts` matches the locality against the **current**
version of every route in the tenant (`reject('locality is referenced by routes')` → **409**). A locality
that only appears in past versions can be archived once its producers are inactive.

## Tests

```bash
pnpm --filter @coleta/api test   # Vitest: health (inject) + schema/service/routes (Testcontainers Postgres)
```

Needs Docker for the integration suites (first run pulls `postgres:16-alpine`). The `health` suite is pure
in-process `fastify.inject` and needs no database. `test/response-encoding.test.ts` walks the app's OWN
route table, so a new route is covered by it the day it is registered.

`scripts/smoke-collection.sh` is the manual counterpart: `curl` against a running stack, from the OTP
login to a conflict resolved by the dairy, ending on a `select count(*) from collection_events` that
proves the ledger only ever grew. It writes to whatever database the API points at — dev stacks only.
