import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'

const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'

describe('api boot', () => {
  let app: FastifyInstance
  beforeAll(async () => {
    // A health-only app: no db, so no auth to authenticate against. The secret is passed by parameter —
    // no process.env to mutate.
    app = buildApp({ authSecret: SECRET })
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
})
