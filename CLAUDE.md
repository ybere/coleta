# CLAUDE.md — coleta

## Language

- All conversation in this project's sessions must be in **Brazilian Portuguese (pt-BR)**.
- All code you write must always be in **English** — identifiers, comments, commit messages, docstrings, and any other text inside source files.

## Configuration

**Every app reads the environment in exactly one file, and only its top-level entry points may call the
parser. Everything else receives the values — as parameters on the server, through context on the clients.**

Each app owns a `loadConfig()` that parses the raw environment (Zod) into a hierarchical, typed `AppConfig`
and **throws on a missing or invalid variable, naming every offender at once** — a misconfigured app dies at
startup rather than at first use.

| App | Parser | Shape | May call `loadConfig()` |
| --- | --- | --- | --- |
| `api` | `src/config.ts` | `server`, `database`, `fileStorage`, `devAuth` | `start()` in `src/server.ts`, the migration CLI in `src/db/migrate.ts` |
| `web` | `src/config.ts` | `api` | `src/main.tsx` |
| `mobile` | `config.ts` | `api` | `app/_layout.tsx` (the expo-router entry) |

- **Nothing else touches `process.env` / `import.meta.env`, and nothing else calls the parser.** Importing
  the config **types** is fine; calling the loader is not.
- **API — pass values down as parameters:** `createDb(config.database)`, `buildApp({ devAuth, isProduction })`,
  `app.register(devAuth, config.devAuth)`. Modules, plugins, services and repositories take what they need.
- **Clients — inject by context:** the entry point parses the config and hands it to `<AppProviders config>`,
  which also builds the SDK client from it. Components and hooks read `useConfig()` / `useSdk()`. The
  `lib/sdk.ts` of each client is a **factory** (`createAppSdk(config)`), never a module singleton.
- Consequence, and the point of the rule: any module, hook or screen can be constructed in a test with plain
  values. Tests never mutate `process.env` and never mock the SDK module — they wrap the tree in
  `<SdkProvider sdk={fake}>`, and the API's integration suites pass their Testcontainers database straight in.
- The rule has **no exceptions**. `drizzle.config.ts` configures no `dbCredentials` at all: `db:generate`
  diffs `schema.ts` against the migrations folder and never opens a connection. Migrations are applied by
  `src/db/migrate.ts`, which has the config.

One root `.env` feeds all three apps, and the bundlers' prefixes are what keep it safe: only `VITE_`-prefixed
vars reach the browser bundle and only `EXPO_PUBLIC_`-prefixed vars reach the app bundle, so the server
secrets in that same file cannot leak into a client. Note that Metro inlines `process.env.EXPO_PUBLIC_*` by
**literal match** at build time — the mobile parser must reference the variable literally, never through a
dynamic lookup, which would compile to `undefined`.

Database credentials are never assembled into a connection string. The `POSTGRES_*` variables map onto the
connection **options** object that postgres-js and drizzle-kit both accept directly, so nothing needs
escaping. There is no `DATABASE_URL`: `docker-compose.yml` provisions the container from the same
`POSTGRES_*` names (with `:-` defaults), which makes the root `.env` the single source of truth.
