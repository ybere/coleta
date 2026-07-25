import {
  accessTokenResult,
  confirmOtp,
  confirmOtpResult,
  endSessionQuery,
  issueAccessToken,
  myCompaniesResult,
  photoUploadGrant,
  profileResult,
  requestOtp,
  startPhotoUpload,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { SESSION_TTL_DAYS } from '../../auth/secrets'
import { reject } from '../../lib/domain-error'
import { SESSION_COOKIE } from '../../plugins/auth'
import type { AuthService } from './service'
import { ACCESS_TOKEN_TTL_SECONDS } from './token-types'

export interface AuthRoutesOptions {
  service: AuthService
  cookieSecure: boolean
}

/**
 * The web sends `X-Client-Type: web` and gets the refresh token as an httpOnly cookie; native sends
 * `native` and gets it in the body. Explicit, never sniffed from the User-Agent (ADR-0005). Returning it
 * in the body to a browser would hand JavaScript the very token httpOnly exists to hide.
 */
const isWeb = (header: string | undefined) => header !== 'native'

/**
 * Everything here stays under `/v1/auth` on purpose: the web's session cookie is scoped
 * `Path=/v1/auth`, so a session-authenticated route mounted anywhere else would simply never receive
 * it in a real browser.
 */
export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (
  app,
  { service, cookieSecure },
) => {
  /**
   * 202, not 201: requesting a code dispatches a message, and there is no `GET /otp/{id}` to point a
   * `Location` at — being unreadable is the entire point of a one-time code. Re-posting is a resend,
   * governed by the cooldown (429), not by an id.
   */
  // No `response` schema: a 202 has no body to serialize, and an empty Zod object is not a schema.
  app.post('/otp', { schema: { body: requestOtp } }, async (req, reply) => {
    await service.requestOtp(req.body.phone, req.ip)
    return reply.code(202).send()
  })

  /** 201: the code is exchanged for a session, and the session is what now exists. */
  app.post(
    '/otp/confirm',
    { schema: { body: confirmOtp, response: { 201: confirmOtpResult } } },
    async (req, reply) => {
      const outcome = await service.confirmOtp(req.body.phone, req.body.code, {
        clientHints: req.body.client_hints,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
      })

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
        return reply.code(201).send({ companies: outcome.companies })
      }
      return reply
        .code(201)
        .send({ session_token: outcome.session_token, companies: outcome.companies })
    },
  )

  app.post(
    '/access-tokens',
    {
      preHandler: app.requireSession,
      schema: { body: issueAccessToken, response: { 201: accessTokenResult } },
    },
    async (req, reply) => {
      const outcome = await service.issueAccessTokenForSession(req.session_id, req.body.company_id)
      return reply.code(201).send({
        access_token: outcome.access_token,
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        company_id: outcome.company_id,
        roles: outcome.roles,
      })
    },
  )

  /** The scope rides in the querystring: a DELETE with a body is poorly supported and discouraged. */
  app.delete(
    '/sessions/current',
    {
      preHandler: app.requireSession,
      schema: { querystring: endSessionQuery },
    },
    async (req, reply) => {
      await service.endSessionById(req.session_id, req.user_id, req.query.scope)
      reply.clearCookie(SESSION_COOKIE, { path: '/v1/auth' })
      return reply.code(204).send()
    },
  )

  app.get(
    '/me',
    { preHandler: app.requireSession, schema: { response: { 200: profileResult } } },
    async (req) => {
      // On a session there is no company, so no roles: the profile header shows identity, not authority.
      const profile = await service.profile(req.user_id, [])
      if (!profile) reject('user not found')
      return profile
    },
  )

  /**
   * The avatar upload lane. It lives HERE, not in the media slice, because the photo hangs off identity
   * (cross-company) rather than off a tenant — and because each domain owns its own format policy. The
   * bytes go straight to storage via the presigned PUT; this API never sees them.
   *
   * The server mints the object key, so the client cannot choose where bytes land, and completion reads
   * the key back from the user row rather than trusting one from the request.
   */
  app.post(
    '/me/photo/uploads',
    {
      preHandler: app.requireSession,
      schema: { body: startPhotoUpload, response: { 201: photoUploadGrant } },
    },
    async (req, reply) => {
      const grant = await service.startPhotoUpload(req.user_id, req.body.content_type)
      return reply.code(201).send(grant)
    },
  )

  /** Verifies the bytes landed and flips the photo to available/failed, answering with the fresh profile. */
  app.post(
    '/me/photo/completion',
    { preHandler: app.requireSession, schema: { response: { 200: profileResult } } },
    async (req) => {
      const profile = await service.completePhotoUpload(req.user_id, [])
      if (!profile) reject('user not found')
      return profile
    },
  )

  app.delete('/me/photo', { preHandler: app.requireSession }, async (req, reply) => {
    await service.deletePhoto(req.user_id)
    return reply.code(204).send()
  })

  /**
   * Cross-tenant and session-authenticated: the Admin Web's entire silent refresh on boot ("who am I,
   * and where can I act?"). It hangs off `/me` because it describes the signed-in user, not a tenant.
   */
  app.get(
    '/me/companies',
    { preHandler: app.requireSession, schema: { response: { 200: myCompaniesResult } } },
    async (req) => ({ companies: await service.companiesOfUser(req.user_id) }),
  )
}
