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
| `api` | `src/config.ts` | `server`, `database`, `devAuth?` | `start()` in `src/server.ts`, the migration CLI in `src/db/migrate.ts` |
| `web` | `src/config.ts` | `api` | `src/main.tsx` |
| `mobile` | `config.ts` | `api` | `app/_layout.tsx` (the expo-router entry) |

**This table is enforced, not advisory.** Biome's `style/noProcessEnv` and a `style/noRestrictedImports`
pattern (both in `packages/config/biome.base.json`) make it a lint error anywhere to read the environment or
to import `loadConfig`. The allowlist of files that may — the parsers, the entry points above, and the
parsers' own tests — lives in the `overrides` of `biome.json` (api + mobile) and `apps/web/biome.json` (web).
Adding a file there is a deliberate architectural decision. Note the config files are plain `.json`: Biome
silently falls back to its defaults if you put `//` comments in them.

- **Importing the config *types* is fine; calling the loader is not.**
- **API — pass values down as parameters:** `createDb(config.database)`, `buildApp({ devAuth, isProduction })`,
  `app.register(devAuth, config.devAuth)`. Modules, plugins, services and repositories take what they need.
- **Clients — inject by context:** the entry point parses the config and hands it to `<AppProviders config>`,
  which builds the SDK client from it. Components and hooks reach the API through `useSdk()`. Neither client
  has an SDK module singleton.
- Consequence, and the point of the rule: any module, hook or screen can be constructed in a test with plain
  values. Tests never mutate `process.env` and never mock the SDK module — they wrap the tree in
  `<SdkProvider sdk={fake}>`, and the API's integration suites pass their Testcontainers database straight in.
- The rule has **no exceptions**. `drizzle.config.ts` configures no `dbCredentials` at all: `db:generate`
  diffs `schema.ts` against the migrations folder and never opens a connection. Migrations are applied by
  `src/db/migrate.ts`, which has the config.

**Validate what the app uses, and nothing else.** The API's parser does not declare the `MINIO_*` vars: they
are read by `docker-compose.yml` today, and the slice that first uploads a file will declare them. Requiring
secrets for a subsystem the process never opens a socket to is ceremony, and ceremony is what gets
`.optional()`-ed away later.

**dev-auth is not a production strategy, and that is enforced in the config, not in a comment.** It injects
one fixed tenant into every request, so in production it would serve every caller as the same company.
`loadConfig` therefore **withholds `devAuth` when `NODE_ENV=production`** (and stops requiring `DEV_COMPANY_ID`
there), and `start()` refuses to boot without an authentication strategy. Until the real auth slice lands,
this API has no production mode — by construction.

One root `.env` feeds all three apps, and the bundlers' prefixes are what keep it safe: only `VITE_`-prefixed
vars reach the browser bundle and only `EXPO_PUBLIC_`-prefixed vars reach the app bundle, so the server
secrets in that same file cannot leak into a client. Note that Metro inlines `process.env.EXPO_PUBLIC_*` by
**literal match** at build time — the mobile parser must reference the variable literally, never through a
dynamic lookup, which would compile to `undefined`.

Database credentials are never assembled into a connection string. The `POSTGRES_*` variables map onto the
connection **options** object that postgres-js and drizzle-kit both accept directly, so nothing needs
escaping. There is no `DATABASE_URL`: `docker-compose.yml` provisions the container from the same
`POSTGRES_*` names (with `:-` defaults), which makes the root `.env` the single source of truth.
