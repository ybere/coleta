import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'

describe('api boot', () => {
  let app: FastifyInstance
  beforeAll(async () => {
    // dev-auth is configured by parameter — no process.env to mutate.
    app = buildApp({
      devAuth: {
        companyId: '01890000-0000-7000-8000-000000000000',
        roles: ['admin', 'driver'],
      },
    })
    await app.ready()
  })
  afterAll(async () => {
    await app.close()
  })

  it('GET /health returns 200 {status:ok}', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok' })
  })

  it('dev-auth injects company_id + roles into the request', async () => {
    const res = await app.inject({ method: 'GET', url: '/dev/context' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      company_id: '01890000-0000-7000-8000-000000000000',
      roles: ['admin', 'driver'],
    })
  })
})
