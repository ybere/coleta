import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import type { DatabaseConfig } from '../config'

/**
 * Creates a Drizzle client over a postgres-js connection. Lazy: no connection is opened until the first
 * query, so importing this (or building the app) does not require a running database.
 *
 * The connection options are passed in — this module never reads the environment (see CLAUDE.md).
 */
export function createDb(config: DatabaseConfig) {
  const sql = postgres(config)
  return { sql, db: drizzle(sql), close: () => sql.end() }
}
export type DbHandle = ReturnType<typeof createDb>
