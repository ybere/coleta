import type { Role } from '@coleta/contracts'
import type { FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import type { TokenService } from '../auth/token-service'
import { reject } from '../lib/domain-error'
import { accessToken } from '../modules/auth/token-types'

declare module 'fastify' {
  interface FastifyRequest {
    user_id: string
    session_id: string
    company_id: string
    roles: Role[]
  }
  /**
   * A ladder of scopes, narrowing at each rung — which is what the names describe, deliberately, rather
   * than the credential format that happens to carry each one.
   */
  interface FastifyInstance {
    /** No company yet: identifies the USER across all of them. Authenticated by the session. */
    requireSession: (req: FastifyRequest) => Promise<void>
    /** Narrows to ONE company: guarantees a trustworthy `req.company_id` — the tenant every query filters by. */
    requireCompanyScope: (req: FastifyRequest) => Promise<void>
    /** Narrows to a role WITHIN that company. Layers on top of requireCompanyScope. */
    requireRole: (role: Role) => (req: FastifyRequest) => Promise<void>
  }
}

/**
 * The port the session guard consumes, declared HERE because the guard is what needs it — the plugin
 * must not know that sessions live in a table, are looked up by hash, or that anything is recorded on
 * the way past. It needs one answer: does this credential identify a live session, and whose?
 *
 * `createSessionAuthenticator` (modules/identity) is the adapter that satisfies it.
 */
export interface SessionAuthenticator {
  authenticateSession(
    presented: string,
    now: Date,
  ): Promise<{ session_id: string; user_id: string } | null>
}

interface AuthPluginOptions {
  tokens: TokenService
  sessions: SessionAuthenticator
}

/** The cookie name the web uses. The app sends the same token as a Bearer instead (ADR-0005). */
export const SESSION_COOKIE = 'coleta_session'

const bearerFrom = (header: string | undefined): string | undefined =>
  header?.startsWith('Bearer ') ? header.slice(7) : undefined

/**
 * Replaces dev-auth. Two credentials travel in the same place, and the distinction is semantic, not
 * syntactic: an access token cannot list your companies, and a session cannot create a producer.
 *
 * `requireSession` delegates to a port; `requireCompanyScope` verifies a signature and nothing else —
 * which is the whole point of the access token being a JWT (ADR-0004). Neither knows a database exists,
 * so both are exercised in test/auth-guards.test.ts without one.
 *
 * NEITHER is a global hook. Both are decorators, attached per route as a `preHandler`, so a route with no
 * guard has no guard: `POST /v1/auth/otp` and `/otp/confirm` are reachable unauthenticated by construction.
 */
export const authPlugin = fp<AuthPluginOptions>(async (app, { tokens, sessions }) => {
  // Fastify 5 forbids a reference-type default on decorateRequest (it would be shared across requests).
  // `roles` is declared with no default and set per-request by the guards, which run before any handler.
  app.decorateRequest('user_id', '')
  app.decorateRequest('session_id', '')
  app.decorateRequest('company_id', '')
  app.decorateRequest('roles')

  // The guards THROW rather than reply: the problem plugin owns the response shape, so a refusal here
  // and a refusal in a service come out of the API identical (ADR-0008).
  app.decorate('requireSession', async (req: FastifyRequest) => {
    // The cookie first: on the web it is the only credential, and it is the one JavaScript cannot forge
    // out of a stolen access token.
    const presented = req.cookies[SESSION_COOKIE] ?? bearerFrom(req.headers.authorization)
    if (!presented) reject('authentication required')

    const session = await sessions.authenticateSession(presented, new Date())
    if (!session) reject('invalid or expired session')

    req.session_id = session.session_id
    req.user_id = session.user_id
  })

  app.decorate('requireCompanyScope', async (req: FastifyRequest) => {
    const presented = bearerFrom(req.headers.authorization)
    if (!presented) reject('authentication required')

    // Transparent: the token names its own signing key, so a token minted before a key rotation still
    // decodes here without this guard knowing a rotation happened.
    const claims = await tokens.decode(accessToken, presented)
    // An opaque session token is not a JWT: decoding fails and returns null. Same landing spot.
    if (!claims) reject('invalid or expired access token')

    req.session_id = claims.session_id
    req.user_id = claims.user_id
    req.company_id = claims.company_id
    req.roles = claims.roles
  })

  app.decorate('requireRole', (role: Role) => async (req: FastifyRequest) => {
    if (!req.roles?.includes(role)) reject('role required', `role '${role}' required`)
  })
})
