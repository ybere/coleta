import { z } from 'zod'

/**
 * The ONE place the environment is read. Top-level scripts (the server entry point, the migration CLI)
 * call loadConfig once at startup and pass the values down; nothing else in the codebase touches
 * process.env. See the "Configuration" section in CLAUDE.md for the rationale.
 *
 * It validates what the API actually uses, and nothing else. The MINIO_* vars in the root .env belong to
 * docker-compose today; they will be declared here by the slice that first uploads a file.
 */

// Rejects "" as absent: an empty variable in a .env is a mistake, not a value.
const required = z.string().min(1)
// Presence is checked before coercion, so an absent port is reported as missing rather than as a bad number.
const requiredPort = required.transform(Number).pipe(z.number().int().positive())

/**
 * The browsers' allowlist. A bare origin only — scheme://host[:port], no path, no trailing slash: the
 * browser sends `Origin: https://app.coleta.com`, so any other spelling compares unequal and would block
 * every request at runtime. Rejecting it here turns that into a boot failure instead.
 */
const isBareOrigin = (value: string) => {
  try {
    return new URL(value).origin === value
  } catch {
    return false
  }
}

const splitList = (raw: string) =>
  raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)

const envSchema = z
  .object({
    PORT: requiredPort.default(3000),
    NODE_ENV: required.default('development'),
    // Comma-separated. Left undefined here so production can be told apart from a default — outside
    // production it falls back to the local dev servers (Vite web, Expo web); see below.
    CORS_ORIGINS: required.optional(),
    POSTGRES_HOST: required,
    POSTGRES_PORT: requiredPort,
    POSTGRES_USER: required,
    POSTGRES_PASSWORD: required,
    POSTGRES_DB: required,
    // Only meaningful outside production, where dev-auth is the only authentication that exists.
    DEV_COMPANY_ID: required.uuid().optional(),
    DEV_ROLES: required.default('admin'),
  })
  .superRefine((e, ctx) => {
    if (e.NODE_ENV !== 'production' && !e.DEV_COMPANY_ID) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DEV_COMPANY_ID'],
        message: 'Required outside production — dev-auth needs a tenant to inject',
      })
    }
    if (e.NODE_ENV === 'production' && !e.CORS_ORIGINS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGINS'],
        message: 'Required in production — the deployed web origin cannot be guessed',
      })
    }
    const malformed = splitList(e.CORS_ORIGINS ?? '').filter((o) => !isBareOrigin(o))
    if (malformed.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGINS'],
        message: `Not bare origins (scheme://host[:port], no path or trailing slash): ${malformed.join(', ')}`,
      })
    }
  })

export type AppConfig = {
  /** `corsOrigins` is the exact allowlist echoed back to the browser — never a wildcard. */
  server: { port: number; isProduction: boolean; corsOrigins: string[] }
  database: DatabaseConfig
  /**
   * Absent in production: dev-auth is a stand-in, not an authentication strategy, so the config refuses to
   * hand it to a production process. `start()` then refuses to boot — see src/server.ts.
   */
  devAuth?: DevAuthConfig
}

/** Connection options, taken as-is by postgres-js. No connection string anywhere. */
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
  const isProduction = e.NODE_ENV === 'production'
  const DEV_ORIGINS = 'http://localhost:5173,http://localhost:8081'
  return {
    server: {
      port: e.PORT,
      isProduction,
      // The superRefine above has already made CORS_ORIGINS non-optional in production.
      corsOrigins: splitList(e.CORS_ORIGINS ?? DEV_ORIGINS),
    },
    database: {
      host: e.POSTGRES_HOST,
      port: e.POSTGRES_PORT,
      user: e.POSTGRES_USER,
      password: e.POSTGRES_PASSWORD,
      database: e.POSTGRES_DB,
    },
    devAuth:
      isProduction || !e.DEV_COMPANY_ID
        ? undefined
        : {
            companyId: e.DEV_COMPANY_ID,
            roles: e.DEV_ROLES.split(',')
              .map((role) => role.trim())
              .filter(Boolean),
          },
  }
}
