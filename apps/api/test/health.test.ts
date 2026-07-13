import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'

describe('health', () => {
  it('answers without a database', async () => {
    const app = buildApp({
      authSecret: 'a-secret-long-enough-for-hs256-signing-0123456789',
      cookieSecure: false,
    })
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok' })
  })

  it('exposes no /dev/context — dev-auth is gone', async () => {
    const app = buildApp({
      authSecret: 'a-secret-long-enough-for-hs256-signing-0123456789',
      cookieSecure: false,
    })
    const res = await app.inject({ method: 'GET', url: '/dev/context' })
    expect(res.statusCode).toBe(404)
  })
})
