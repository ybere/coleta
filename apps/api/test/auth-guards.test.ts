import cookie from '@fastify/cookie'
import Fastify from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { createTokenService } from '../src/auth/token-service'
import { accessToken } from '../src/modules/auth/token-types'
import { authPlugin, SESSION_COOKIE, type SessionAuthenticator } from '../src/plugins/auth'
import { problemPlugin } from '../src/plugins/problem'
import { TEST_ACTIVE_KID, TEST_JWKS } from './support/auth'

/**
 * The guards, with NO database. That is the point of the plugin depending on a port rather than on a
 * repository: authenticating a credential is transport logic, and transport logic should be testable in
 * milliseconds. The end-to-end wiring against real rows stays in auth-plugin.test.ts.
 */
const SESSION = '01890a5d-ac96-774b-bcce-b302099a8005'
const USER = '01890a5d-ac96-774b-bcce-b302099a8003'
const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'

const tokens = createTokenService(TEST_JWKS, TEST_ACTIVE_KID)

/** Answers for exactly one token and refuses everything else — a stand-in for the sessions table. */
const authenticatorFor = (validToken: string): SessionAuthenticator => ({
  authenticateSession: vi.fn(async (presented: string) =>
    presented === validToken ? { session_id: SESSION, user_id: USER } : null,
  ),
})

async function appWith(sessions: SessionAuthenticator) {
  const app = Fastify({ logger: false })
  await app.register(cookie)
  // The guards THROW their refusal; this plugin is what turns it into the 401/403 problem body.
  await app.register(problemPlugin)
  await app.register(authPlugin, { tokens, sessions })

  app.get('/session', { preHandler: app.requireSession }, async (req) => ({
    session_id: req.session_id,
    user_id: req.user_id,
  }))
  app.get('/company', { preHandler: app.requireCompanyScope }, async (req) => ({
    company_id: req.company_id,
    roles: req.roles,
  }))
  app.get(
    '/admin-only',
    { preHandler: [app.requireCompanyScope, app.requireRole('admin')] },
    async () => ({ ok: true }),
  )
  await app.ready()
  return app
}

const claims = {
  session_id: SESSION,
  user_id: USER,
  company_id: COMPANY,
  roles: ['driver' as const],
}

describe('requireSession', () => {
  it('rejects a request carrying no credential at all', async () => {
    const app = await appWith(authenticatorFor('live'))
    const res = await app.inject({ method: 'GET', url: '/session' })
    expect(res.statusCode).toBe(401)
    expect(res.json()).toMatchObject({ status: 401, code: 'authentication required' })
  })

  it('accepts the session as a cookie — how the web authenticates', async () => {
    const app = await appWith(authenticatorFor('live'))
    const res = await app.inject({
      method: 'GET',
      url: '/session',
      cookies: { [SESSION_COOKIE]: 'live' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ session_id: SESSION, user_id: USER })
  })

  it('accepts the same session as a Bearer — how the app authenticates (ADR-0005)', async () => {
    const app = await appWith(authenticatorFor('live'))
    const res = await app.inject({
      method: 'GET',
      url: '/session',
      headers: { authorization: 'Bearer live' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ session_id: SESSION, user_id: USER })
  })

  it('prefers the cookie when both are present — JavaScript cannot forge it', async () => {
    const sessions = authenticatorFor('live')
    const app = await appWith(sessions)
    await app.inject({
      method: 'GET',
      url: '/session',
      cookies: { [SESSION_COOKIE]: 'live' },
      headers: { authorization: 'Bearer other' },
    })
    expect(sessions.authenticateSession).toHaveBeenCalledWith('live', expect.any(Date))
  })

  it('rejects a credential the authenticator does not recognise', async () => {
    const app = await appWith(authenticatorFor('live'))
    const res = await app.inject({
      method: 'GET',
      url: '/session',
      headers: { authorization: 'Bearer revoked' },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json()).toMatchObject({ status: 401, code: 'invalid or expired session' })
  })

  it('ignores an Authorization header that is not a Bearer', async () => {
    const app = await appWith(authenticatorFor('live'))
    const res = await app.inject({
      method: 'GET',
      url: '/session',
      headers: { authorization: 'Basic live' },
    })
    expect(res.statusCode).toBe(401)
  })
})

describe('requireCompanyScope', () => {
  it('scopes the request to the company and roles in the token', async () => {
    const app = await appWith(authenticatorFor('live'))
    const jwt = await tokens.encode(accessToken, claims, new Date())
    const res = await app.inject({
      method: 'GET',
      url: '/company',
      headers: { authorization: `Bearer ${jwt}` },
    })
    expect(res.json()).toEqual({ company_id: COMPANY, roles: ['driver'] })
  })

  it('never consults the session store — a JWT is self-contained', async () => {
    const sessions = authenticatorFor('live')
    const app = await appWith(sessions)
    const jwt = await tokens.encode(accessToken, claims, new Date())
    await app.inject({
      method: 'GET',
      url: '/company',
      headers: { authorization: `Bearer ${jwt}` },
    })
    expect(sessions.authenticateSession).not.toHaveBeenCalled()
  })

  it('refuses a session token where an access token is required', async () => {
    const app = await appWith(authenticatorFor('live'))
    const res = await app.inject({
      method: 'GET',
      url: '/company',
      headers: { authorization: 'Bearer live' },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json()).toMatchObject({ status: 401, code: 'invalid or expired access token' })
  })

  it('does not read the cookie — the access token travels in the header only', async () => {
    const app = await appWith(authenticatorFor('live'))
    const jwt = await tokens.encode(accessToken, claims, new Date())
    const res = await app.inject({
      method: 'GET',
      url: '/company',
      cookies: { [SESSION_COOKIE]: jwt },
    })
    expect(res.statusCode).toBe(401)
  })
})

describe('requireRole', () => {
  it('refuses a role the token does not carry', async () => {
    const app = await appWith(authenticatorFor('live'))
    const jwt = await tokens.encode(accessToken, claims, new Date())
    const res = await app.inject({
      method: 'GET',
      url: '/admin-only',
      headers: { authorization: `Bearer ${jwt}` },
    })
    expect(res.statusCode).toBe(403)
    // The CODE is generic and the role goes in `detail`: a client switches on the former, a person
    // reads the latter.
    expect(res.json()).toMatchObject({
      status: 403,
      code: 'role required',
      detail: "role 'admin' required",
    })
  })

  it('accepts when the token carries it', async () => {
    const app = await appWith(authenticatorFor('live'))
    const jwt = await tokens.encode(accessToken, { ...claims, roles: ['admin'] }, new Date())
    const res = await app.inject({
      method: 'GET',
      url: '/admin-only',
      headers: { authorization: `Bearer ${jwt}` },
    })
    expect(res.statusCode).toBe(200)
  })
})
