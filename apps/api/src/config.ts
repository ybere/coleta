import { z } from 'zod'
import type { JwkSet } from './auth/token-service'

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

/**
 * The signing keys travel as a JWK Set (RFC 7517) in ONE variable, because a key set is variable-length
 * and rotation adds and removes entries — one numbered variable per key would be harder to operate than
 * the thing it describes. It is also the shape `jose` and every JWKS consumer already speak.
 *
 * Only Ed25519 PRIVATE keys are accepted: `kty`/`crv` pin the algorithm at the boundary, and `d` is what
 * makes a key able to sign. A public-only set would boot happily and fail on the first login.
 */
const jwkSchema = z.object({
  kid: required,
  kty: z.literal('OKP'),
  crv: z.literal('Ed25519'),
  x: required,
  d: required,
})

const jwkSetSchema = z
  .string()
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw) as unknown
    } catch {
      ctx.addIssue({ code: 'custom', message: 'must be valid JSON' })
      return z.NEVER
    }
  })
  .pipe(z.object({ keys: z.array(jwkSchema).min(1, 'must contain at least one key') }))
  .superRefine((set, ctx) => {
    const seen = new Set<string>()
    for (const key of set.keys) {
      // Two keys under one id make lookup ambiguous, and the token that fails is whichever one loses.
      if (seen.has(key.kid)) {
        ctx.addIssue({ code: 'custom', message: `duplicate key id: ${key.kid}` })
      }
      seen.add(key.kid)
    }
  })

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
    // Root of the pepper for every STORED hash (sessions, OTP codes, invites). 32 chars is the floor for
    // a secret that is not trivially attacked offline. It signs nothing — see AUTH_JWT_KEYS for that.
    AUTH_HASH_SECRET: required.min(32, 'must be at least 32 characters'),
    AUTH_JWT_KEYS: jwkSetSchema,
    AUTH_JWT_ACTIVE_KID: required,
    // Object store for the media lane. Endpoint/keys point at MinIO in dev and S3 (or any S3-compatible
    // store) in prod — the same two credentials docker-compose gives the MinIO server. `forcePathStyle`
    // is on by default because MinIO does not do virtual-host bucket addressing.
    MINIO_ENDPOINT: required,
    MINIO_ACCESS_KEY: required,
    MINIO_SECRET_KEY: required,
    MINIO_BUCKET: required,
    MINIO_REGION: required.default('us-east-1'),
    MINIO_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('true'),
    TRUST_PROXY: z.enum(['true', 'false']).default('false'),
    // Pino's levels. 'info' logs one line per request plus every 5xx; 'silent' turns logging off
    // entirely, which is a deliberate operational choice, never a default.
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((e, ctx) => {
    if (e.NODE_ENV === 'production' && !e.CORS_ORIGINS) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'Required in production — the deployed web origin cannot be guessed',
      })
    }
    if (!e.AUTH_JWT_KEYS.keys.some((k) => k.kid === e.AUTH_JWT_ACTIVE_KID)) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_JWT_ACTIVE_KID'],
        message: `'${e.AUTH_JWT_ACTIVE_KID}' is not a key id in AUTH_JWT_KEYS`,
      })
    }
    const malformed = splitList(e.CORS_ORIGINS ?? '').filter((o) => !isBareOrigin(o))
    if (malformed.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: `Not bare origins (scheme://host[:port], no path or trailing slash): ${malformed.join(', ')}`,
      })
    }
  })

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent'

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
    /**
     * How much the process says about itself. A 500 the operator cannot see is a 500 nobody fixes, so
     * the floor is 'info' — the server always logs, and only an explicit LOG_LEVEL=silent stops it.
     */
    logLevel: LogLevel
  }
  database: DatabaseConfig
  /**
   * Two credentials, two independent secrets — because they rotate on opposite schedules.
   *
   * `hashSecret` is the root of the pepper for everything STORED hashed (session tokens, OTP codes,
   * invite tokens). Rotating it invalidates every one of those rows at once, so in practice it does not
   * rotate.
   *
   * `jwtKeys` signs access tokens, and `activeKid` picks which key does. Because every token names its
   * key in the `kid` header, this set can hold the outgoing and incoming key at the same time: add the
   * new key, move `activeKid`, and drop the old one once the access-token TTL has elapsed. Nobody is
   * logged out. Tying the two to one secret is exactly what used to make this impossible.
   */
  auth: { hashSecret: string; jwtKeys: JwkSet; activeKid: string; cookieSecure: boolean }
  /** Object store for the media lane, taken as-is by `createS3Storage`. */
  storage: StorageConfig
}

/** Connection options, taken as-is by postgres-js. No connection string anywhere. */
export type DatabaseConfig = {
  host: string
  port: number
  user: string
  password: string
  database: string
}

/** S3-compatible object-store options, taken as-is by the AWS SDK client in `createS3Storage`. */
export type StorageConfig = {
  endpoint: string
  region: string
  accessKey: string
  secretKey: string
  bucket: string
  forcePathStyle: boolean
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
      logLevel: e.LOG_LEVEL,
    },
    database: {
      host: e.POSTGRES_HOST,
      port: e.POSTGRES_PORT,
      user: e.POSTGRES_USER,
      password: e.POSTGRES_PASSWORD,
      database: e.POSTGRES_DB,
    },
    auth: {
      hashSecret: e.AUTH_HASH_SECRET,
      jwtKeys: e.AUTH_JWT_KEYS,
      activeKid: e.AUTH_JWT_ACTIVE_KID,
      // A Secure cookie is refused by the browser over plain http, so it cannot be on in local dev.
      cookieSecure: isProduction,
    },
    storage: {
      endpoint: e.MINIO_ENDPOINT,
      region: e.MINIO_REGION,
      accessKey: e.MINIO_ACCESS_KEY,
      secretKey: e.MINIO_SECRET_KEY,
      bucket: e.MINIO_BUCKET,
      forcePathStyle: e.MINIO_FORCE_PATH_STYLE === 'true',
    },
  }
}
