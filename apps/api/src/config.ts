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
    // 32 chars is the floor for an HS256 key that is not trivially attacked offline.
    AUTH_TOKEN_SECRET: required.min(32, 'must be at least 32 characters'),
    TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  })
  .superRefine((e, ctx) => {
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
  server: {
    port: number
    isProduction: boolean
    corsOrigins: string[]
    /**
     * Behind a load balancer, `req.ip` is the proxy unless Fastify is told how many hops to trust — and
     * the per-IP OTP limit then throttles the whole system as one caller (5 sends/hour TOTAL). Off by
     * default: naive `trustProxy: true` on a directly-exposed server lets any client spoof its IP via
     * X-Forwarded-For, which un-limits the OTP send cap AND falsifies the session audit trail.
     */
    trustProxy: boolean
  }
  database: DatabaseConfig
  /**
   * `tokenSecret` is the root the token mint derives its keys from (HKDF): the JWT signing key and the
   * pepper for every stored hash (session tokens, OTP codes, invite tokens). Rotating it invalidates all
   * of them and logs everyone out — acceptable for a root secret; per-use rotation is what the HKDF
   * split exists to enable later.
   */
  auth: { tokenSecret: string; cookieSecure: boolean }
}

/** Connection options, taken as-is by postgres-js. No connection string anywhere. */
export type DatabaseConfig = {
  host: string
  port: number
  user: string
  password: string
  database: string
}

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
      trustProxy: e.TRUST_PROXY === 'true',
    },
    database: {
      host: e.POSTGRES_HOST,
      port: e.POSTGRES_PORT,
      user: e.POSTGRES_USER,
      password: e.POSTGRES_PASSWORD,
      database: e.POSTGRES_DB,
    },
    auth: {
      tokenSecret: e.AUTH_TOKEN_SECRET,
      // A Secure cookie is refused by the browser over plain http, so it cannot be on in local dev.
      cookieSecure: isProduction,
    },
  }
}
