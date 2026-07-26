# CLAUDE.md — coleta

## Language

- All conversation in this project's sessions must be in **Brazilian Portuguese (pt-BR)**.
- All code you write must always be in **English** — identifiers, comments, commit messages, docstrings, and any other text inside source files.

## Code graph

**This repo is indexed by CodeGraph. The graph is the first place you look for code — grep and file reads
are the fallback, not the entry point.**

The index lives in `.codegraph/` (git-ignored, local to each machine) and models the monorepo as symbols and
edges: who calls what, who imports what, which routes exist, what a change ripples into. A monorepo with
three apps and shared packages is exactly the shape where "grep for the name" is worst — the same identifier
recurs across `api`, `web`, `mobile` and `packages/`, and grep cannot tell a definition from a re-export from
a coincidence. The graph can.

**Freshness is enforced by a hook, not by discipline.** A `UserPromptSubmit` hook in `.claude/settings.json`
runs `codegraph sync --quiet` before every prompt, so the index is current by the time the model reads it.
This is deliberate: an instruction in a doc is a convention the model may drop under context pressure, while
a hook is executed by the harness every single turn. Never hand-roll a "remember to sync" step — if the hook
is failing, fix the hook. It is `async` and swallows its own errors, so a broken or slow index degrades to a
stale graph, never to a blocked prompt.

**Reach for the graph before grep** whenever the question is *where is this*, *who calls this*, or *what
breaks if I change this*. The tool reference — `codegraph_explore`, `codegraph_node`, `codegraph_impact` and
friends, plus their shell equivalents — is maintained by the installer in `.claude/CLAUDE.md`, between the
`CODEGRAPH_START`/`CODEGRAPH_END` markers. **Do not restate or edit that block here or there:** `codegraph
install` and `codegraph upgrade` rewrite it wholesale, so anything you add inside it is lost on the next
upgrade. This section carries the project's policy; that block carries the vendor's API.

Two habits the graph does not replace. It indexes **symbols**, so prose — `DESIGN.md`, `CONTEXT.md`, the
contracts under `prototype/ref/` — still needs reading. And a symbol the graph has never seen is a symbol you
are about to write: for new code, the graph tells you where it *should* attach, not that it exists.

## Configuration

**Every app reads the environment in exactly one file, and only its top-level entry points may call the
parser. Everything else receives the values — as parameters on the server, through context on the clients.**

Each app owns a `loadConfig()` that parses the raw environment (Zod) into a hierarchical, typed `AppConfig`
and **throws on a missing or invalid variable, naming every offender at once** — a misconfigured app dies at
startup rather than at first use.

| App | Parser | Shape | May call `loadConfig()` |
| --- | --- | --- | --- |
| `api` | `src/config.ts` | `server`, `database`, `auth`, `storage` | `start()` in `src/server.ts`, the migration CLI in `src/db/migrate.ts`, the seed CLI in `src/db/seed.ts` |
| `web` | `src/config.ts` | `api` | `src/main.tsx` |
| `mobile` | `config.ts` | `api` | `app/_layout.tsx` (the expo-router entry) |

**This table is enforced, not advisory.** Biome's `style/noProcessEnv` and a `style/noRestrictedImports`
pattern (both in `packages/config/biome.base.json`) make it a lint error anywhere to read the environment or
to import `loadConfig`. The allowlist of files that may — the parsers, the entry points above, and the
parsers' own tests — lives in the `overrides` of `biome.json` (api + mobile) and `apps/web/biome.json` (web).
Adding a file there is a deliberate architectural decision. Note the config files are plain `.json`: Biome
silently falls back to its defaults if you put `//` comments in them.

- **Importing the config *types* is fine; calling the loader is not.**
- **API — pass values down as parameters:** `createDb(config.database)`,
  `buildApp({ db, authSecret, cookieSecure, corsOrigins, messaging, auth, storage })`. Modules, plugins,
  services and repositories take what they need — the media slice takes a `StoragePort` built from
  `config.storage` (`createS3Storage`), injected the same way messaging is.
- **Clients — inject by context:** the entry point parses the config and hands it to `<AppProviders config>`,
  which builds the SDK client from it. Components and hooks reach the API through `useSdk()`. Neither client
  has an SDK module singleton.
- Consequence, and the point of the rule: any module, hook or screen can be constructed in a test with plain
  values. Tests never mutate `process.env` and never mock the SDK module — they wrap the tree in
  `<SdkProvider sdk={fake}>`, and the API's integration suites pass their Testcontainers database straight in.
- The rule has **no exceptions**. `drizzle.config.ts` configures no `dbCredentials` at all: `db:generate`
  diffs `schema.ts` against the migrations folder and never opens a connection. Migrations are applied by
  `src/db/migrate.ts`, which has the config.

**Validate what the app uses, and nothing else.** The API's parser now declares the `MINIO_*` vars as the
`storage` block, because the media slice uploads files through them — a missing bucket or endpoint is a boot
failure, not a first-upload one. They are the same two credentials `docker-compose.yml` gives the MinIO
server. The rule still holds for subsystems the process never opens a socket to: requiring their secrets is
ceremony, and ceremony is what gets `.optional()`-ed away later.

**Authentication is real, and the API has a production mode.** Identity is a phone plus a 6-digit OTP;
a login opens an opaque, hashed, cross-company session (90 days, FIXED — after that, a new OTP), which
is exchanged at `POST /v1/auth/access-tokens` for a short-lived JWT scoped to ONE company and its roles.
The database is consulted at that exchange, not on every request — so a revoked session cannot mint a
new access token, while an already-issued one dies within 15 minutes. Two Fastify guards enforce the
split: `requireSession` for cross-company endpoints (all mounted under `/v1/auth`, where the web
session cookie's `Path` reaches), `requireCompanyScope` for company-scoped ones. In production, messaging is
deliberately absent until the provider slice lands: the API boots, and `POST /v1/auth/otp` answers
`503 messaging unavailable` — the dev stub that logs OTP codes never runs there. Outside
production, `start()` mounts `devAuthModule` (`src/modules/auth/dev.ts`) — same interface as
`authModule`, but `POST /v1/auth/otp/confirm` also accepts the fixed dev master code `000000`.
`buildApp` defaults to the production module, so the master code never exists in production, by
construction.

**Tokens are minted by a primitive that knows no domain.** `src/auth/token-service.ts` encodes and
decodes arbitrary payloads under ONE algorithm for the whole system (Ed25519), and `src/auth/secrets.ts`
handles the opaque credentials (session tokens, OTP codes, invite tokens — HMAC with a pepper, no JWT).
The two are separate because they rotate on opposite schedules, and merging them is what used to make
the signing key unrotatable. A module that needs a token of its own declares a **descriptor** — `kind`,
TTL and a Zod payload schema — as `src/modules/auth/token-types.ts` does for the access token, and never
edits a shared file. `decode` validates that schema rather than casting, checks the `kind`, and resolves
the signing key from the token's `kid` transparently. Rotation is therefore additive: `AUTH_JWT_KEYS`
holds a JWK Set, `AUTH_JWT_ACTIVE_KID` picks the signer, the other keys keep verifying, and
`AUTH_HASH_SECRET` is now only the pepper root. Generate a key with
`pnpm --filter @coleta/api keys:generate`; the API refuses to boot on an unusable key set. See
[ADR-0004](docs/adr/0004-sessao-opaca-e-access-token-jwt.md),
[ADR-0005](docs/adr/0005-transporte-do-refresh-token-por-superficie.md),
[ADR-0006](docs/adr/0006-mensageria-como-porta.md) and
[ADR-0007](docs/adr/0007-token-service-generico-e-rotacao-de-chaves.md).

**The API is resource-oriented, and a failure is an HTTP status.** Each aggregate is a plural
collection with the id in the path; `POST` creates, `PATCH` edits the attributes that do NOT version
the composition, and `PUT` on a sub-resource (`/producers/{id}/locality`, `/routes/{id}/localities`)
states the desired end state for the parts that DO. Every failure leaves as RFC 9457
`application/problem+json`, shaped in ONE place (`src/plugins/problem.ts`) from a `DomainError` a
service threw; the `code` is stable and switchable by the clients, and the status comes from the single
table in `packages/contracts/src/common/problem.ts`. Creation stays idempotent because the client
generates the uuidV7 and it IS the resource id: re-posting it answers 200 with the existing resource,
never 409. Three traps worth knowing — a refusal that must leave a written trace (the OTP attempt
counter) has to be RETURNED from the transaction and thrown after the commit, or the exception rolls
the write back; a static path segment must be registered before its `/:id` sibling; and **a response
schema is ENCODED, not merely validated** (`fastify-type-provider-zod` serialises with `safeEncode`),
so a `.transform()` anywhere inside it has no inverse and turns every read of that route into a 500.
Normalisation belongs to the REQUEST schema — hence the pair `phone` (normalises, for bodies) and
`phoneValue` (the already-normalised value, for responses) in `common/phone.ts`. The rule is enforced
by `apps/api/test/response-encoding.test.ts`, which walks the app's own route table, so a new route is
covered the day it is registered. See [ADR-0008](docs/adr/0008-api-rest-orientada-a-recursos.md).

**A coleta é um ledger append-only, e nada nele é atualizado.** Um run congela o roster resolvido da
rota no start (`run_snapshot_producers`) e a partir daí só existem eventos: uma correção, uma resolução
de conflito e a decisão sobre uma avulsa são LINHAS NOVAS que nomeiam o que substituem em
`supersedes_ids` (`[]` = medição, 1 = correção, N = resolução). O valor atual é "o evento que ninguém
substituiu" — regra que vive em UM lugar, `@coleta/core` (`projectRun`), e não em SQL espalhado. Quatro
consequências que se erram por adivinhação: `0` litros é um valor deliberado e `null` é ausência de
registro (F3), então corrigir para `0` É o delete deste sistema; conflito é 2+ PARTES correntes do mesmo
`(produtor, data)` — uma por run, mais cada evento sem run sozinho (`currentParts`) — derivado na
leitura, nunca uma tabela de estado, e nunca resolvido automaticamente (C3); uma resolução tem de
substituir todos os valores correntes do par e sempre o evento CORRENTE, ou o par reabre sozinho ou a
decisão do laticínio some; e finalizar é hard só para o app — um lançamento tardio é ACEITO com
`late_entry`, não recusado (F6). Não há índice único em `(company, rota, data, motorista)`: dois
motoristas no mesmo dia é real, e é o que produz os conflitos. Contrato completo em
[docs/contracts/coleta.md](docs/contracts/coleta.md); o walk end-to-end em
`apps/api/scripts/smoke-collection.sh`.

**A 500 says nothing on the wire, so it has to say everything in the log.** The problem plugin
deliberately withholds internal messages from the client, which makes the log the only account of the
failure: it records the route, the tenant (`company_id`/`user_id`) and the flattened `cause` chain —
the real reason for a query or serialization failure is one or two `cause` links below the wrapper
that surfaces, and pino's default error serializer stops at the first. The running server therefore
ALWAYS logs: `LOG_LEVEL` defaults to `info` and only an explicit `silent` turns it off. The log has
two audiences and `loggerOptions()` in `src/server.ts` is the one place that chooses between them —
one JSON object per line in production, because that is what an aggregator indexes, and `pino-pretty`
everywhere else, because a wall of JSON is why a 500 gets scrolled past in a terminal. `buildApp`
still defaults to `logger: false` so the suites stay quiet — a test that wants the log passes its own
stream, as `apps/api/test/error-logging.test.ts` does.

The first company and its first admin are created by `pnpm --filter @coleta/api seed` — until the
super-admin console exists, that script IS company creation, and the first admin cannot be invited
because inviting requires an admin.

One root `.env` feeds all three apps, and the bundlers' prefixes are what keep it safe: only `VITE_`-prefixed
vars reach the browser bundle and only `EXPO_PUBLIC_`-prefixed vars reach the app bundle, so the server
secrets in that same file cannot leak into a client. Note that Metro inlines `process.env.EXPO_PUBLIC_*` by
**literal match** at build time — the mobile parser must reference the variable literally, never through a
dynamic lookup, which would compile to `undefined`.

Database credentials are never assembled into a connection string. The `POSTGRES_*` variables map onto the
connection **options** object that postgres-js and drizzle-kit both accept directly, so nothing needs
escaping. There is no `DATABASE_URL`: `docker-compose.yml` provisions the container from the same
`POSTGRES_*` names (with `:-` defaults), which makes the root `.env` the single source of truth.

## Frontend UI

**Primitives are vendored, not hand-rolled, and the two clients share one vocabulary.** The web uses
**shadcn/ui** (`apps/web/src/components/ui`) and the mobile app uses **react-native-reusables**
(`apps/mobile/components/ui`) — same component and variant names, so a `Button` reads the same on both.
The code lives in the repo (copy-paste ownership, like the rest of the system), imported through the `@/`
alias (`@/components/ui/...`, `@/lib/utils`). Add a web component with
`pnpm dlx shadcn@latest add <name>`; author the mobile counterpart to match. `cn()` (`clsx` +
`tailwind-merge`) lives in each app's `lib/utils.ts`.

**Colors flow from `@coleta/tokens` through CSS variables — never re-theme a component.** The hex in
`packages/tokens/src/tokens.ts` stays the single source of truth; `buildThemeCss()` derives the shadcn/RNR
**HSL variables** (`--primary`, `--primary-foreground`, `--ring`, `--radius`, …) and the preset maps every
color to `hsl(var(--x))`. `pnpm --filter @coleta/tokens gen:css` materialises the `:root`/`.dark` block
into `apps/web/src/index.css` (selector `.dark`) and `apps/mobile/global.css` (selector `.dark:root`, what
NativeWind v4 class-based dark expects) — **run it after touching tokens or `semantic.ts`**, or the
anti-drift test (`packages/tokens/test/gen-css.test.ts`) fails. Dark mode is `darkMode: class` on both.
See [ADR-0009](docs/adr/0009-shadcn-rnr-e-tokens-css-vars-hsl.md).

Two traps. **`muted` is a background now, not text** — shadcn's semantics: use `text-muted-foreground`
for subtitles/metadata; `bg-muted` is a subtle surface. And **TypeScript 7 dropped `baseUrl`** — the `@/`
alias is declared with `paths` alone (`"@/*": ["./src/*"]` web, `["./*"]` mobile), plus `resolve.alias` in
`vite.config.ts` for the web bundler; adding a `baseUrl` is now a hard `tsc` error. The generated
`components/ui/**` gets a Biome style override in each app's `biome.json`, since CLI-authored code does not
follow the repo's lint rules.
