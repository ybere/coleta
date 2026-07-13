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
  DEV_COMPANY_ID: '01890000-0000-7000-8000-000000000000',
  DEV_ROLES: 'admin',
}

describe('loadConfig', () => {
  it('parses the environment into a hierarchical config', () => {
    expect(loadConfig(env)).toEqual({
      server: {
        port: 3000,
        isProduction: false,
        corsOrigins: ['http://localhost:5173', 'http://localhost:8081'],
      },
      database: {
        host: 'localhost',
        port: 5432,
        user: 'coleta',
        password: 'coleta',
        database: 'coleta',
      },
      devAuth: {
        companyId: '01890000-0000-7000-8000-000000000000',
        roles: ['admin'],
      },
    })
  })

  it('ignores variables it does not own, such as the MinIO ones docker-compose reads', () => {
    const withMinio = { ...env, MINIO_ACCESS_KEY: 'coleta', MINIO_SECRET_KEY: 'coleta12345' }
    expect(loadConfig(withMinio)).toEqual(loadConfig(env))
  })

  it('splits DEV_ROLES into a trimmed list', () => {
    expect(loadConfig({ ...env, DEV_ROLES: 'admin, driver ,' }).devAuth?.roles).toEqual([
      'admin',
      'driver',
    ])
  })

  it('defaults the API port to 3000', () => {
    const { PORT: _omitted, ...withoutPort } = env
    expect(loadConfig(withoutPort).server.port).toBe(3000)
  })

  it('reports every invalid variable at once, not just the first', () => {
    const broken = { ...env, POSTGRES_HOST: '', POSTGRES_PORT: 'abc', DEV_COMPANY_ID: 'nope' }
    const run = () => loadConfig(broken)
    expect(run).toThrow(/POSTGRES_HOST/)
    expect(run).toThrow(/POSTGRES_PORT/)
    expect(run).toThrow(/DEV_COMPANY_ID/)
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

describe('loadConfig — dev-auth is not a production strategy', () => {
  // CORS_ORIGINS has no default in production, so a valid production env must carry it.
  const production = { ...env, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.coleta.com' }

  it('marks production', () => {
    expect(loadConfig(production).server.isProduction).toBe(true)
  })

  it('withholds devAuth in production, even when the DEV_* vars are set', () => {
    expect(loadConfig(production).devAuth).toBeUndefined()
  })

  it('does not require the DEV_* vars in production', () => {
    const { DEV_COMPANY_ID: _a, DEV_ROLES: _b, ...bare } = production
    expect(() => loadConfig(bare)).not.toThrow()
  })

  it('requires DEV_COMPANY_ID outside production, where dev-auth is the only auth there is', () => {
    const { DEV_COMPANY_ID: _omitted, ...withoutTenant } = env
    expect(() => loadConfig(withoutTenant)).toThrow(/DEV_COMPANY_ID/)
  })
})

describe('loadConfig — CORS_ORIGINS', () => {
  const production = { ...env, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.coleta.com' }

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
