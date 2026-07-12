import { z } from 'zod'

/**
 * The ONE place the environment is read. Top-level scripts (the server entry point, the migration CLI)
 * call loadConfig once at startup and pass the values down; nothing else in the codebase touches
 * process.env. See the "Configuration" section in CLAUDE.md for the rationale.
 */

// Rejects "" as absent: an empty variable in a .env is a mistake, not a value.
const required = z.string().min(1)
// Presence is checked before coercion, so an absent port reports "Required" rather than "received nan".
const requiredPort = required.pipe(z.coerce.number().int().positive())

const envSchema = z.object({
  PORT: requiredPort.default('3000'),
  NODE_ENV: required.default('development'),
  POSTGRES_HOST: required,
  POSTGRES_PORT: requiredPort,
  POSTGRES_USER: required,
  POSTGRES_PASSWORD: required,
  POSTGRES_DB: required,
  MINIO_ENDPOINT: required.url(),
  MINIO_ACCESS_KEY: required,
  MINIO_SECRET_KEY: required,
  DEV_COMPANY_ID: required.uuid(),
  DEV_ROLES: required.default('admin'),
})

export type AppConfig = {
  server: { port: number; isProduction: boolean }
  database: DatabaseConfig
  fileStorage: { endpoint: string; accessKey: string; secretKey: string }
  devAuth: DevAuthConfig
}

/** Connection options, taken as-is by both postgres-js and drizzle-kit. No connection string anywhere. */
export type DatabaseConfig = {
  host: string
  port: number
  user: string
  password: string
  database: string
}

export type DevAuthConfig = { companyId: string; roles: string[] }

/** Throws on an incomplete or invalid environment, naming every offending variable at once. */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    throw new Error(`Invalid environment:\n  ${problems.join('\n  ')}`)
  }
  const e = parsed.data
  return {
    server: { port: e.PORT, isProduction: e.NODE_ENV === 'production' },
    database: {
      host: e.POSTGRES_HOST,
      port: e.POSTGRES_PORT,
      user: e.POSTGRES_USER,
      password: e.POSTGRES_PASSWORD,
      database: e.POSTGRES_DB,
    },
    fileStorage: {
      endpoint: e.MINIO_ENDPOINT,
      accessKey: e.MINIO_ACCESS_KEY,
      secretKey: e.MINIO_SECRET_KEY,
    },
    devAuth: {
      companyId: e.DEV_COMPANY_ID,
      roles: e.DEV_ROLES.split(',')
        .map((role) => role.trim())
        .filter(Boolean),
    },
  }
}
