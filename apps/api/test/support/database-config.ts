import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import type { DatabaseConfig } from '../../src/config'

/** The connection options for an ephemeral Testcontainers Postgres, in the shape the app takes. */
export function databaseConfigOf(container: StartedPostgreSqlContainer): DatabaseConfig {
  return {
    host: container.getHost(),
    port: container.getPort(),
    user: container.getUsername(),
    password: container.getPassword(),
    database: container.getDatabase(),
  }
}
