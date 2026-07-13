import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'

const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'

/**
 * The CSRF defence rests on every request being preflighted, and a request is only preflighted when its
 * content type is NOT one of the three "simple" ones. Fastify ships a text/plain parser by default —
 * leaving it registered would let a cross-site <form> post to a cookie-authenticated endpoint without
 * the browser ever asking CORS for permission. See ADR-0005.
 */
describe('simple content types are refused', () => {
  // The routes must EXIST for a content-type rejection to be observable: Fastify parses the body
  // AFTER routing, so an app built without them answers 404 for every case below and the test
  // proves nothing. No handler ever runs (the parser or the schema rejects first), so the database
  // is never touched — an empty stub is enough.
  const app = buildApp({
    db: {} as never,
    authSecret: SECRET,
    cookieSecure: false,
    corsOrigins: ['http://localhost:5173'],
  })

  it('refuses text/plain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-otp',
      headers: { 'content-type': 'text/plain' },
      payload: '{"id":"x"}',
    })
    expect(res.statusCode).toBe(415)
  })

  it('refuses application/x-www-form-urlencoded', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-otp',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'id=x',
    })
    expect(res.statusCode).toBe(415)
  })

  it('refuses multipart/form-data', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-otp',
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      payload: '--x--',
    })
    expect(res.statusCode).toBe(415)
  })

  it('accepts application/json — the only content type this API speaks', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-otp',
      headers: { 'content-type': 'application/json' },
      payload: { id: 'not-a-uuid' },
    })
    // 400 from validation, NOT 415: the parser accepted it and the schema rejected it.
    expect(res.statusCode).toBe(400)
  })
})
