import { PROBLEM_MEDIA_TYPE } from '@coleta/contracts'
import Fastify, { type FastifyRequest } from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { describe, expect, it } from 'vitest'
import type { AccessQueries } from '../src/modules/access/queries'
import { accessRoutes } from '../src/modules/access/routes'
import type { AccessService } from '../src/modules/access/service'
import { authRoutes } from '../src/modules/auth/routes'
import type { AuthService } from '../src/modules/auth/service'
import { problemPlugin } from '../src/plugins/problem'

const MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8004'
const USER = '01890a5d-ac96-774b-bcce-b302099a8003'
const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'

/**
 * A detail read of a missing resource is a genuine 404, and — like every other failure in this API —
 * it leaves as `application/problem+json` with a stable `code` (ADR-0008). There is no second error
 * dialect any more: the `{ message }` bodies these routes used to hand-roll are gone, and so is the
 * old distinction between "a 404 from a query" and "a rejection from a command".
 *
 * No session or token machinery here — just the routes' own 404 shaping over a stub returning null.
 */
const buildApp = async () => {
  const app = Fastify().withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  await app.register(problemPlugin)
  return app
}

describe('identity detail reads answer a miss with problem+json', () => {
  it('GET /me: a missing user is 404 with code "user not found"', async () => {
    const app = await buildApp()
    app.decorateRequest('user_id', '')
    app.decorateRequest('session_id', '')
    app.decorate('requireSession', async (req: FastifyRequest) => {
      req.user_id = USER
      req.session_id = 'session'
    })
    const service = { profile: async () => null } as unknown as AuthService
    await app.register(authRoutes, { service, cookieSecure: false })
    await app.ready()

    const res = await app.inject({ method: 'GET', url: '/me' })
    expect(res.statusCode).toBe(404)
    expect(res.headers['content-type']).toContain(PROBLEM_MEDIA_TYPE)
    expect(res.json()).toMatchObject({
      type: '/errors/user-not-found',
      status: 404,
      code: 'user not found',
    })
  })

  it('GET /members/{id}: a missing membership is 404 with code "membership not found"', async () => {
    const app = await buildApp()
    app.decorateRequest('company_id', '')
    app.decorate('requireCompanyScope', async (req: FastifyRequest) => {
      req.company_id = COMPANY
    })
    app.decorate('requireRole', () => async () => {})
    const service = {} as AccessService
    const queries = { member: async () => undefined } as unknown as AccessQueries
    await app.register(accessRoutes, { service, queries })
    await app.ready()

    const res = await app.inject({ method: 'GET', url: `/members/${MEMBERSHIP}` })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toMatchObject({ status: 404, code: 'membership not found' })
  })

  it('a non-uuid in the path is a 400 validation problem, never a 404', async () => {
    const app = await buildApp()
    app.decorateRequest('company_id', '')
    app.decorate('requireCompanyScope', async (req: FastifyRequest) => {
      req.company_id = COMPANY
    })
    app.decorate('requireRole', () => async () => {})
    const queries = { member: async () => undefined } as unknown as AccessQueries
    await app.register(accessRoutes, { service: {} as AccessService, queries })
    await app.ready()

    const res = await app.inject({ method: 'GET', url: '/members/not-a-uuid' })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toMatchObject({ status: 400, code: 'validation failed' })
  })
})
