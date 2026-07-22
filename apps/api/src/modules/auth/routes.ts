import {
  accessTokenResult,
  confirmOtp,
  confirmOtpResult,
  endSession,
  issueAccessToken,
  myCompaniesResult,
  profileResult,
  requestOtp,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { SESSION_TTL_DAYS } from '../../auth/secrets'
import { SESSION_COOKIE } from '../../plugins/auth'
import type { AuthService } from './service'
import { ACCESS_TOKEN_TTL_SECONDS } from './token-types'

export interface AuthRoutesOptions {
  service: AuthService
  cookieSecure: boolean
}

const ok = z.object({ status: z.literal('accepted') })
const dup = z.object({ status: z.literal('duplicate') })
const problem = z.object({ status: z.literal('rejected'), reason: z.string() })
const result = z.union([ok, dup, problem])

/**
 * Body returned when a detail query targets a resource absent from the tenant (HTTP 404) — the house
 * shape shared with catalog and access. Distinct from `problem`: a genuine 404 is a missing resource,
 * a `rejected` is a domain refusal that still returns HTTP 200.
 */
const notFound = z.object({ message: z.string() })

/**
 * The web sends `X-Client-Type: web` and gets the refresh token as an httpOnly cookie; native sends
 * `native` and gets it in the body. Explicit, never sniffed from the User-Agent (ADR-0005). Returning it
 * in the body to a browser would hand JavaScript the very token httpOnly exists to hide.
 */
const isWeb = (header: string | undefined) => header !== 'native'

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (
  app,
  { service, cookieSecure },
) => {
  app.post('/request-otp', { schema: { body: requestOtp, response: { 200: result } } }, (req) =>
    service.requestOtp(req.body.id, req.body.phone, req.ip),
  )

  app.post(
    '/confirm-otp',
    { schema: { body: confirmOtp, response: { 200: z.union([confirmOtpResult, problem]) } } },
    async (req, reply) => {
      const outcome = await service.confirmOtp(req.body.id, req.body.phone, req.body.code, {
        clientHints: req.body.client_hints,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
      })
      if (outcome.status === 'rejected') return outcome

      if (isWeb(req.headers['x-client-type'] as string | undefined)) {
        reply.setCookie(SESSION_COOKIE, outcome.session_token, {
          httpOnly: true,
          secure: cookieSecure,
          // Strict: the browser refuses to attach this on ANY cross-site navigation or request, which is
          // half of the CSRF defence. The other half is the JSON-only content type (see server.ts).
          sameSite: 'strict',
          path: '/v1/auth',
          maxAge: SESSION_TTL_DAYS * 86_400,
        })
        return { companies: outcome.companies }
      }
      return { session_token: outcome.session_token, companies: outcome.companies }
    },
  )

  app.post(
    '/issue-access-token',
    {
      preHandler: app.requireSession,
      schema: { body: issueAccessToken, response: { 200: z.union([accessTokenResult, problem]) } },
    },
    async (req) => {
      const outcome = await service.issueAccessTokenForSession(req.session_id, req.body.company_id)
      if (outcome.status === 'rejected') return outcome
      return {
        access_token: outcome.access_token,
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        company_id: outcome.company_id,
        roles: outcome.roles,
      }
    },
  )

  app.post(
    '/end-session',
    { preHandler: app.requireSession, schema: { body: endSession, response: { 200: result } } },
    async (req, reply) => {
      const outcome = await service.endSessionById(req.session_id, req.user_id, req.body.scope)
      reply.clearCookie(SESSION_COOKIE, { path: '/v1/auth' })
      return outcome
    },
  )

  app.get(
    '/profile',
    { preHandler: app.requireSession, schema: { response: { 200: profileResult, 404: notFound } } },
    async (req, reply) => {
      // On a session there is no company, so no roles: the profile header shows identity, not authority.
      const profile = await service.profile(req.user_id, [])
      if (!profile) return reply.code(404).send({ message: 'user not found' })
      return profile
    },
  )

  /**
   * Cross-tenant, session-authenticated — and mounted HERE, under /v1/auth, deliberately: the web
   * session cookie is scoped `Path=/v1/auth`, so a browser would never send it to any other mount
   * point. This route is the Admin Web's entire silent refresh ("who am I, and where can I act?").
   */
  app.get(
    '/my-companies',
    { preHandler: app.requireSession, schema: { response: { 200: myCompaniesResult } } },
    async (req) => ({ companies: await service.companiesOfUser(req.user_id) }),
  )
}
