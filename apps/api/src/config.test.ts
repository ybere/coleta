import { describe, expect, it } from 'vitest'
import { loadConfig } from './config'

const K1 = {
  kid: 'k1',
  kty: 'OKP',
  crv: 'Ed25519',
  x: '7EavbEgyC9iZsA8f0mP3_NnruPWNOYcgMrD1Q1HGySU',
  d: 'WAjSSjxP7mk2sBpFjOYPkXp0h8eONdvK4lsQOScj7Tw',
}
const K2 = {
  kid: 'k2',
  kty: 'OKP',
  crv: 'Ed25519',
  x: 'PoJBWkmhalPLI59VMy4pcaw6F5GoDIS1e1BGFxzS89U',
  d: '0xr5yYE91INUxZF2y22q0T9DvcxU5JOuga4SbAm5B5k',
}

const jwks = (...keys: unknown[]) => JSON.stringify({ keys })

const AUTH = {
  AUTH_HASH_SECRET: 'a-secret-long-enough-for-the-pepper-0123456789',
  AUTH_JWT_KEYS: jwks(K1, K2),
  AUTH_JWT_ACTIVE_KID: 'k1',
}

// The object store the media lane needs. The API now owns these — endpoint/keys are the same two the
// MinIO server takes in docker-compose.
const MINIO = {
  MINIO_ENDPOINT: 'http://localhost:9000',
  MINIO_ACCESS_KEY: 'coleta',
  MINIO_SECRET_KEY: 'coleta12345',
  MINIO_BUCKET: 'coleta-media',
}

const env = {
  PORT: '3000',
  NODE_ENV: 'development',
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'coleta',
  POSTGRES_PASSWORD: 'coleta',
  POSTGRES_DB: 'coleta',
  ...AUTH,
  ...MINIO,
}

const base = {
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'coleta',
  POSTGRES_PASSWORD: 'secret',
  POSTGRES_DB: 'coleta',
  ...AUTH,
  ...MINIO,
}

describe('loadConfig', () => {
  it('parses the environment into a hierarchical config', () => {
    expect(loadConfig(env)).toEqual({
      server: {
        port: 3000,
        isProduction: false,
        corsOrigins: ['http://localhost:5173', 'http://localhost:8081'],
        trustProxy: false,
        // Absent LOG_LEVEL means 'info', never silence: a server nobody can hear is undebuggable.
        logLevel: 'info',
      },
      database: {
        host: 'localhost',
        port: 5432,
        user: 'coleta',
        password: 'coleta',
        database: 'coleta',
      },
      auth: {
        hashSecret: 'a-secret-long-enough-for-the-pepper-0123456789',
        jwtKeys: { keys: [K1, K2] },
        activeKid: 'k1',
        cookieSecure: false,
      },
      storage: {
        endpoint: 'http://localhost:9000',
        region: 'us-east-1',
        accessKey: 'coleta',
        secretKey: 'coleta12345',
        bucket: 'coleta-media',
        forcePathStyle: true,
      },
    })
  })

  it('owns the MinIO vars now that the media slice uploads files', () => {
    // They used to be ignored (docker-compose's business only). The slice that uploads declares them, so
    // a missing bucket or endpoint is now a boot failure, not a first-upload failure.
    const { MINIO_BUCKET: _b, ...withoutBucket } = env
    expect(() => loadConfig(withoutBucket)).toThrow(/MINIO_BUCKET/)
    const { MINIO_ENDPOINT: _e, ...withoutEndpoint } = env
    expect(() => loadConfig(withoutEndpoint)).toThrow(/MINIO_ENDPOINT/)
  })

  it('defaults the storage region and path-style, which MinIO needs', () => {
    const { storage } = loadConfig(env)
    expect(storage.region).toBe('us-east-1')
    expect(storage.forcePathStyle).toBe(true)
  })

  it('defaults the API port to 3000', () => {
    const { PORT: _omitted, ...withoutPort } = env
    expect(loadConfig(withoutPort).server.port).toBe(3000)
  })

  it('reports every invalid variable at once, not just the first', () => {
    const broken = { ...env, POSTGRES_HOST: '', POSTGRES_PORT: 'abc', AUTH_HASH_SECRET: 'short' }
    const run = () => loadConfig(broken)
    expect(run).toThrow(/POSTGRES_HOST/)
    expect(run).toThrow(/POSTGRES_PORT/)
    expect(run).toThrow(/AUTH_HASH_SECRET/)
  })

  it('treats an empty value as missing', () => {
    expect(() => loadConfig({ ...env, POSTGRES_PASSWORD: '' })).toThrow(/POSTGRES_PASSWORD/)
  })

  it('reports an absent numeric variable as missing, not as a bad number', () => {
    const { POSTGRES_PORT: _omitted, ...withoutPort } = env
    const run = () => loadConfig(withoutPort)
    // Asserts the intent, not the validator's exact wording: it names the variable, and never blames NaN
    // (which is what a naive coercion of `undefined` would report).
    expect(run).toThrow(/POSTGRES_PORT/)
    expect(run).not.toThrow(/nan/i)
  })
})

describe('auth config', () => {
  it('requires AUTH_HASH_SECRET in every environment', () => {
    const { AUTH_HASH_SECRET: _omitted, ...withoutSecret } = base
    expect(() => loadConfig(withoutSecret)).toThrow(/AUTH_HASH_SECRET/)
  })

  it('rejects a pepper root too short to be worth peppering with', () => {
    expect(() => loadConfig({ ...base, AUTH_HASH_SECRET: 'short' })).toThrow(/AUTH_HASH_SECRET/)
  })

  it('marks the cookie Secure in production', () => {
    const config = loadConfig({
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.coleta.com',
    })
    expect(config.auth.cookieSecure).toBe(true)
  })

  it('leaves the cookie non-Secure in development, where there is no TLS', () => {
    expect(loadConfig(base).auth.cookieSecure).toBe(false)
  })

  it('no longer knows anything about dev-auth', () => {
    const config = loadConfig({ ...base, DEV_COMPANY_ID: 'ignored', DEV_ROLES: 'admin' })
    expect('devAuth' in config).toBe(false)
  })

  it('parses TRUST_PROXY into the server config, defaulting to false', () => {
    expect(loadConfig(base).server.trustProxy).toBe(false)
    expect(loadConfig({ ...base, TRUST_PROXY: 'true' }).server.trustProxy).toBe(true)
  })
})

/**
 * The whole point of validating the key set HERE is that a bad one becomes a boot failure. Left to
 * runtime, the same mistake surfaces as "nobody can log in" long after the deploy.
 */
describe('jwt signing keys', () => {
  it('parses the JWK set and the active key id', () => {
    const { auth } = loadConfig(base)
    expect(auth.jwtKeys.keys.map((k) => k.kid)).toEqual(['k1', 'k2'])
    expect(auth.activeKid).toBe('k1')
  })

  it('requires the key set and the active key id', () => {
    const { AUTH_JWT_KEYS: _keys, AUTH_JWT_ACTIVE_KID: _kid, ...without } = base
    const run = () => loadConfig(without)
    expect(run).toThrow(/AUTH_JWT_KEYS/)
    expect(run).toThrow(/AUTH_JWT_ACTIVE_KID/)
  })

  it('rejects malformed JSON', () => {
    expect(() => loadConfig({ ...base, AUTH_JWT_KEYS: '{keys:' })).toThrow(/AUTH_JWT_KEYS/)
  })

  it('rejects an empty key set — there would be nothing to sign with', () => {
    expect(() => loadConfig({ ...base, AUTH_JWT_KEYS: jwks() })).toThrow(/AUTH_JWT_KEYS/)
  })

  it('rejects a key that is not Ed25519', () => {
    const rsa = { kid: 'k1', kty: 'RSA', n: 'x', e: 'AQAB', d: 'y' }
    expect(() => loadConfig({ ...base, AUTH_JWT_KEYS: jwks(rsa) })).toThrow(/AUTH_JWT_KEYS/)
  })

  it('rejects a public-only key, which could verify but never sign', () => {
    const { d: _private, ...publicOnly } = K1
    expect(() => loadConfig({ ...base, AUTH_JWT_KEYS: jwks(publicOnly) })).toThrow(/AUTH_JWT_KEYS/)
  })

  it('rejects a duplicated key id, which would make key lookup ambiguous', () => {
    expect(() => loadConfig({ ...base, AUTH_JWT_KEYS: jwks(K1, { ...K2, kid: 'k1' }) })).toThrow(
      /AUTH_JWT_KEYS/,
    )
  })

  it('rejects an active key id that is not in the set', () => {
    expect(() => loadConfig({ ...base, AUTH_JWT_ACTIVE_KID: 'k9' })).toThrow(/AUTH_JWT_ACTIVE_KID/)
  })
})

describe('loadConfig — CORS_ORIGINS', () => {
  const production = { ...env, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.coleta.com' }

  it('marks production', () => {
    expect(loadConfig(production).server.isProduction).toBe(true)
  })

  it('defaults to the local web and Expo-web dev servers outside production', () => {
    expect(loadConfig(env).server.corsOrigins).toEqual([
      'http://localhost:5173',
      'http://localhost:8081',
    ])
  })

  it('splits the list into trimmed origins', () => {
    const origins = loadConfig({
      ...env,
      CORS_ORIGINS: 'https://app.coleta.com, https://admin.coleta.com ,',
    }).server.corsOrigins
    expect(origins).toEqual(['https://app.coleta.com', 'https://admin.coleta.com'])
  })

  it('requires CORS_ORIGINS in production — there is no sane default for a deployed origin', () => {
    const { CORS_ORIGINS: _omitted, ...withoutOrigins } = production
    expect(() => loadConfig(withoutOrigins)).toThrow(/CORS_ORIGINS/)
  })

  it('accepts an explicit list in production', () => {
    const config = loadConfig({ ...production, CORS_ORIGINS: 'https://app.coleta.com' })
    expect(config.server.corsOrigins).toEqual(['https://app.coleta.com'])
  })

  it('rejects an entry that is not a bare origin, which would silently never match', () => {
    // A path or a trailing slash is the classic mistake: the browser sends `Origin: https://app.coleta.com`,
    // so `https://app.coleta.com/` would compare unequal and every request would be blocked at runtime.
    expect(() => loadConfig({ ...env, CORS_ORIGINS: 'https://app.coleta.com/' })).toThrow(
      /CORS_ORIGINS/,
    )
    expect(() => loadConfig({ ...env, CORS_ORIGINS: 'app.coleta.com' })).toThrow(/CORS_ORIGINS/)
  })

  it('treats an empty value as missing', () => {
    expect(() => loadConfig({ ...production, CORS_ORIGINS: '' })).toThrow(/CORS_ORIGINS/)
  })
})
