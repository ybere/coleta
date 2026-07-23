import { defineConfig } from 'drizzle-kit'

// `db:generate` diffs schema.ts against the migrations folder and never opens a connection, so no
// credentials are configured here. Migrations are applied by `src/db/migrate.ts`, which has the config.
export default defineConfig({
  schema: [
    './src/modules/catalog/schema.ts',
    './src/modules/identity/schema.ts',
    './src/modules/media/schema.ts',
    './src/modules/routes/schema.ts',
  ],
  out: './migrations',
  dialect: 'postgresql',
})
