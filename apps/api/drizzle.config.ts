import { defineConfig } from 'drizzle-kit'

// `db:generate` diffs schema.ts against the migrations folder and never opens a connection, so no
// credentials are configured here. Migrations are applied by `src/db/migrate.ts`, which has the config.
export default defineConfig({
  schema: [
    // Shared column/enum builders live here (e.g. `mediaStatusEnum`). It MUST be scanned: an enum used
    // only through a spread helper (`fileRef`) is invisible to drizzle-kit unless the file that DEFINES
    // the `pgEnum` is in the glob — otherwise the diff sees the columns but not the type and emits a
    // spurious `DROP TYPE`.
    './src/db/columns.ts',
    './src/modules/catalog/schema.ts',
    './src/modules/collection/schema.ts',
    './src/modules/identity/schema.ts',
    './src/modules/media/schema.ts',
    './src/modules/routes/schema.ts',
  ],
  out: './migrations',
  dialect: 'postgresql',
})
