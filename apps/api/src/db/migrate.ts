import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { type DatabaseConfig, loadConfig } from '../config'

/**
 * Applies all pending Drizzle migrations from the migrations/ folder to the given database. The connection
 * options are passed in: the `migrate` script below supplies them from the config, the integration tests
 * supply their Testcontainers database.
 */
export async function runMigrations(config: DatabaseConfig): Promise<void> {
  const sql = postgres({ ...config, max: 1 })
  try {
    await migrate(drizzle(sql), {
      migrationsFolder: new URL('../../migrations', import.meta.url).pathname,
    })
  } finally {
    await sql.end()
  }
}

// CLI entry (`tsx src/db/migrate.ts`) — a top-level script, so it may read the environment.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations(loadConfig().database)
    .then(() => {
      console.log('migrations applied')
      process.exit(0)
    })
    .catch((e) => {
      console.error(e)
      process.exit(1)
    })
}
