import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'

const ALLOWED = 'http://localhost:5173'
const DENIED = 'https://evil.example'
const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'

describe('CORS', () => {
  let app: FastifyInstance
  beforeAll(async () => {
    app = buildApp({
      authSecret: SECRET,
      cookieSecure: false,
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

  it.each(['GET', 'POST'])('permits %s, which the SDK can issue', async (verb) => {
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

  it('does not advertise verbs no client sends — a smaller preflight surface', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/v1/catalog/create-locality',
      headers: {
        origin: ALLOWED,
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'content-type',
      },
    })
    expect(String(res.headers['access-control-allow-methods'])).not.toContain('PUT')
  })

  it('allows credentials, because the web authenticates with an httpOnly cookie', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/v1/auth/confirm-otp',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    })
    expect(res.headers['access-control-allow-credentials']).toBe('true')
  })

  it('never answers a preflight from an origin outside the allowlist', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/v1/auth/confirm-otp',
      headers: {
        origin: 'https://evil.example.com',
        'access-control-request-method': 'POST',
      },
    })
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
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
