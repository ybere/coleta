import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

/**
 * Creates a Drizzle client over a postgres-js connection. Lazy: no connection is opened until the first
 * query, so importing this (or building the app) does not require a running database. The schema is wired
 * in a later task.
 */
export function createDb(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is not set')
  const sql = postgres(connectionString)
  return { sql, db: drizzle(sql) }
}
export type DbHandle = ReturnType<typeof createDb>
