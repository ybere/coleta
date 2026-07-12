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
  MINIO_ENDPOINT: 'http://localhost:9000',
  MINIO_ACCESS_KEY: 'coleta',
  MINIO_SECRET_KEY: 'coleta12345',
  DEV_COMPANY_ID: '01890000-0000-7000-8000-000000000000',
  DEV_ROLES: 'admin',
}

describe('loadConfig', () => {
  it('parses the environment into a hierarchical config', () => {
    expect(loadConfig(env)).toEqual({
      server: { port: 3000, isProduction: false },
      database: {
        host: 'localhost',
        port: 5432,
        user: 'coleta',
        password: 'coleta',
        database: 'coleta',
      },
      fileStorage: {
        endpoint: 'http://localhost:9000',
        accessKey: 'coleta',
        secretKey: 'coleta12345',
      },
      devAuth: {
        companyId: '01890000-0000-7000-8000-000000000000',
        roles: ['admin'],
      },
    })
  })

  it('splits DEV_ROLES into a trimmed list', () => {
    expect(loadConfig({ ...env, DEV_ROLES: 'admin, driver ,' }).devAuth.roles).toEqual([
      'admin',
      'driver',
    ])
  })

  it('marks production so the dev routes can be withheld', () => {
    expect(loadConfig({ ...env, NODE_ENV: 'production' }).server.isProduction).toBe(true)
  })

  it('defaults the API port to 3000', () => {
    const { PORT: _omitted, ...withoutPort } = env
    expect(loadConfig(withoutPort).server.port).toBe(3000)
  })

  it('reports every invalid variable at once, not just the first', () => {
    const broken = { ...env, POSTGRES_HOST: '', POSTGRES_PORT: 'abc', MINIO_ENDPOINT: 'not-a-url' }
    const run = () => loadConfig(broken)
    expect(run).toThrow(/POSTGRES_HOST/)
    expect(run).toThrow(/POSTGRES_PORT/)
    expect(run).toThrow(/MINIO_ENDPOINT/)
  })

  it('treats an empty value as missing', () => {
    expect(() => loadConfig({ ...env, POSTGRES_PASSWORD: '' })).toThrow(/POSTGRES_PASSWORD/)
  })

  it('reports an absent numeric variable as missing, not as a bad number', () => {
    const { POSTGRES_PORT: _omitted, ...withoutPort } = env
    expect(() => loadConfig(withoutPort)).toThrow(/POSTGRES_PORT: Required/)
  })
})
