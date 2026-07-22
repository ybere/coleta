import type { Role } from '@coleta/contracts'
import type { FastifyReply, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import type { Secrets } from '../auth/secrets'
import type { TokenService } from '../auth/token-service'
import { accessToken } from '../modules/auth/token-types'
import type { Db } from '../modules/catalog/repository'
import { identityRepository } from '../modules/identity/repository'

declare module 'fastify' {
  interface FastifyRequest {
    user_id: string
    session_id: string
    company_id: string
    roles: Role[]
  }
  interface FastifyInstance {
    /** Cross-company: authenticated by the SESSION (cookie or header). */
    requireSession: (req: FastifyRequest, reply: FastifyReply) => Promise<void>
    /** Company-scoped: authenticated by the ACCESS token (JWT). */
    requireCompany: (req: FastifyRequest, reply: FastifyReply) => Promise<void>
    /** Layers on top of requireCompany. */
    requireRole: (role: Role) => (req: FastifyRequest, reply: FastifyReply) => Promise<void>
  }
}

interface AuthPluginOptions {
  db: Db
  tokens: TokenService
  secrets: Secrets
}

/** The cookie name the web uses. The app sends the same token as a Bearer instead (ADR-0005). */
export const SESSION_COOKIE = 'coleta_session'

const bearerFrom = (header: string | undefined): string | undefined =>
  header?.startsWith('Bearer ') ? header.slice(7) : undefined

/**
 * Replaces dev-auth. Two credentials travel in the same place, and the distinction is semantic, not
 * syntactic: an access token cannot list your companies, and a session cannot create a producer.
 *
 * The database is touched by `requireSession` only. `requireCompany` verifies a signature and nothing
 * else — which is the whole point of the access token being a JWT (ADR-0004).
 *
 * NEITHER is a global hook. Both are decorators, attached per route as a `preHandler`, so a route with no
 * guard has no guard: `request-otp` and `confirm-otp` are reachable unauthenticated by construction.
 */
export const authPlugin = fp<AuthPluginOptions>(async (app, { db, tokens, secrets }) => {
  const repo = identityRepository(db)

  // Fastify 5 forbids a reference-type default on decorateRequest (it would be shared across requests).
  // `roles` is declared with no default and set per-request by the guards, which run before any handler.
  app.decorateRequest('user_id', '')
  app.decorateRequest('session_id', '')
  app.decorateRequest('company_id', '')
  app.decorateRequest('roles')

  app.decorate('requireSession', async (req: FastifyRequest, reply: FastifyReply) => {
    // The cookie first: on the web it is the only credential, and it is the one JavaScript cannot forge
    // out of a stolen access token.
    const presented = req.cookies[SESSION_COOKIE] ?? bearerFrom(req.headers.authorization)
    if (!presented) return reply.code(401).send({ message: 'authentication required' })

    const now = new Date()
    const session = await repo.findValidSession(secrets.hashToken(presented), now)
    // A JWT presented here hashes to nothing that matches a session row, so it lands exactly here.
    if (!session) return reply.code(401).send({ message: 'invalid or expired session' })

    req.session_id = session.id
    req.user_id = session.userId
    // Fire-and-forget, and it MEANS it: last-activity is metadata, and a failed touch must never
    // turn a valid request into a 500. No await, and the rejection is swallowed.
    void repo.touchSession(session.id, now).catch(() => {})
  })

  app.decorate('requireCompany', async (req: FastifyRequest, reply: FastifyReply) => {
    const presented = bearerFrom(req.headers.authorization)
    if (!presented) return reply.code(401).send({ message: 'authentication required' })

    // Transparent: the token names its own signing key, so a token minted before a key rotation still
    // decodes here without this guard knowing a rotation happened.
    const claims = await tokens.decode(accessToken, presented)
    // An opaque session token is not a JWT: decoding fails and returns null. Same landing spot.
    if (!claims) return reply.code(401).send({ message: 'invalid or expired access token' })

    req.session_id = claims.session_id
    req.user_id = claims.user_id
    req.company_id = claims.company_id
    req.roles = claims.roles
  })

  app.decorate('requireRole', (role: Role) => async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.roles?.includes(role)) {
      return reply.code(403).send({ message: `role '${role}' required` })
    }
  })
})
