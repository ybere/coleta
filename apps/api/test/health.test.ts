import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'
import { AUTH_FIXTURE } from './support/auth'

describe('health', () => {
  it('answers without a database', async () => {
    const app = buildApp({
      ...AUTH_FIXTURE,
      cookieSecure: false,
    })
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok' })
  })

  it('exposes no /dev/context — dev-auth is gone', async () => {
    const app = buildApp({
      ...AUTH_FIXTURE,
      cookieSecure: false,
    })
    const res = await app.inject({ method: 'GET', url: '/dev/context' })
    expect(res.statusCode).toBe(404)
  })
})
