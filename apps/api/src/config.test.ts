import { describe, expect, it } from 'vitest'
import { loadConfig } from './config'

const env = {
  PORT: '3000',
  NODE_ENV: 'development',
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'coleta',
  POSTGRES_PASSWORD: 'coleta',
  POSTGRES_DB: 'coleta',
  AUTH_TOKEN_SECRET: 'a-secret-long-enough-for-hs256-signing-0123456789',
}

const base = {
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'coleta',
  POSTGRES_PASSWORD: 'secret',
  POSTGRES_DB: 'coleta',
  AUTH_TOKEN_SECRET: 'a-secret-long-enough-for-hs256-signing-0123456789',
}

describe('loadConfig', () => {
  it('parses the environment into a hierarchical config', () => {
    expect(loadConfig(env)).toEqual({
      server: {
        port: 3000,
        isProduction: false,
        corsOrigins: ['http://localhost:5173', 'http://localhost:8081'],
        trustProxy: false,
      },
      database: {
        host: 'localhost',
        port: 5432,
        user: 'coleta',
        password: 'coleta',
        database: 'coleta',
      },
      auth: {
        tokenSecret: 'a-secret-long-enough-for-hs256-signing-0123456789',
        cookieSecure: false,
      },
    })
  })

  it('ignores variables it does not own, such as the MinIO ones docker-compose reads', () => {
    const withMinio = { ...env, MINIO_ACCESS_KEY: 'coleta', MINIO_SECRET_KEY: 'coleta12345' }
    expect(loadConfig(withMinio)).toEqual(loadConfig(env))
  })

  it('defaults the API port to 3000', () => {
    const { PORT: _omitted, ...withoutPort } = env
    expect(loadConfig(withoutPort).server.port).toBe(3000)
  })

  it('reports every invalid variable at once, not just the first', () => {
    const broken = { ...env, POSTGRES_HOST: '', POSTGRES_PORT: 'abc', AUTH_TOKEN_SECRET: 'short' }
    const run = () => loadConfig(broken)
    expect(run).toThrow(/POSTGRES_HOST/)
    expect(run).toThrow(/POSTGRES_PORT/)
    expect(run).toThrow(/AUTH_TOKEN_SECRET/)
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
  it('requires AUTH_TOKEN_SECRET in every environment', () => {
    const { AUTH_TOKEN_SECRET: _omitted, ...withoutSecret } = base
    expect(() => loadConfig(withoutSecret)).toThrow(/AUTH_TOKEN_SECRET/)
  })

  it('rejects a secret too short to sign with', () => {
    expect(() => loadConfig({ ...base, AUTH_TOKEN_SECRET: 'short' })).toThrow(/AUTH_TOKEN_SECRET/)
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
