import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'

const ALLOWED = 'http://localhost:5173'
const DENIED = 'https://evil.example'

describe('CORS', () => {
  let app: FastifyInstance
  beforeAll(async () => {
    app = buildApp({
      devAuth: { companyId: '01890000-0000-7000-8000-000000000000', roles: ['admin'] },
      corsOrigins: [ALLOWED],
    })
    await app.ready()
  })
  afterAll(async () => {
    await app.close()
  })

  // The browser fires this before every SDK call: the JSON content-type makes the request non-simple.
  it('answers the preflight of an allowed origin with the headers the SDK actually sends', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/v1/catalog/create-locality',
      headers: {
        origin: ALLOWED,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,authorization',
      },
    })
    expect(res.statusCode).toBeLessThan(300)
    expect(res.headers['access-control-allow-origin']).toBe(ALLOWED)
    const allowedHeaders = String(res.headers['access-control-allow-headers']).toLowerCase()
    expect(allowedHeaders).toContain('content-type')
    expect(allowedHeaders).toContain('authorization')
  })

  // A verb the SDK can issue but the preflight does not advertise is refused by the browser before the
  // route is ever reached — so the allowlist has to track packages/sdk/src/http.ts.
  it.each([
    'GET',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
  ])('permits %s, which the SDK can issue', async (verb) => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/v1/catalog/create-locality',
      headers: {
        origin: ALLOWED,
        'access-control-request-method': verb,
        'access-control-request-headers': 'content-type',
      },
    })
    expect(String(res.headers['access-control-allow-methods'])).toContain(verb)
  })

  it('echoes the allowed origin on the actual response, not just on the preflight', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', headers: { origin: ALLOWED } })
    expect(res.statusCode).toBe(200)
    expect(res.headers['access-control-allow-origin']).toBe(ALLOWED)
  })

  it('withholds the header from an origin that is not on the list', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', headers: { origin: DENIED } })
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('never answers with a wildcard, which would open the API to every site', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', headers: { origin: ALLOWED } })
    expect(res.headers['access-control-allow-origin']).not.toBe('*')
  })

  it('varies on Origin, so a cached response is not replayed to another origin', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', headers: { origin: ALLOWED } })
    expect(String(res.headers.vary)).toContain('Origin')
  })

  it('serves same-origin (no Origin header) traffic untouched', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
  })
})
