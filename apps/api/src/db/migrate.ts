import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

/**
 * Applies all pending Drizzle migrations from the migrations/ folder to the given database.
 * Reused by both the `migrate` npm script and the Testcontainers integration test.
 */
export async function runMigrations(connectionString = process.env.DATABASE_URL): Promise<void> {
  if (!connectionString) throw new Error('DATABASE_URL is not set')
  const sql = postgres(connectionString, { max: 1 })
  try {
    await migrate(drizzle(sql), {
      migrationsFolder: new URL('../../migrations', import.meta.url).pathname,
    })
  } finally {
    await sql.end()
  }
}

// CLI entry: `tsx src/db/migrate.ts`
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => {
      console.log('migrations applied')
      process.exit(0)
    })
    .catch((e) => {
      console.error(e)
      process.exit(1)
    })
}
