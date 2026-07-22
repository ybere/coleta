import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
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

const MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8004'
const USER = '01890a5d-ac96-774b-bcce-b302099a8003'
const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'

/**
 * A detail query on a missing resource is a genuine HTTP 404 whose body is `{ message }` — the house
 * shape shared by every detail route (see catalog's `/producer` and `/locality`). A domain rejection,
 * by contrast, is HTTP 200 with `{ status: 'rejected', reason }`; the two must never be confused. This
 * suite pins that BOTH identity-area detail queries answer a miss with the house 404 shape, matching
 * catalog — no session/token machinery, just the route's own 404 shaping over a stub that returns null.
 */
describe('identity detail queries answer a miss with the house 404 shape', () => {
  it('GET /profile: a missing user is 404 { message }, not a rejected envelope', async () => {
    const app = Fastify().withTypeProvider<ZodTypeProvider>()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.decorateRequest('user_id', '')
    app.decorateRequest('session_id', '')
    app.decorate('requireSession', async (req: FastifyRequest, _reply: FastifyReply) => {
      req.user_id = USER
      req.session_id = 'session'
    })
    const service = { profile: async () => null } as unknown as AuthService
    await app.register(authRoutes, { service, cookieSecure: false })
    await app.ready()

    const res = await app.inject({ method: 'GET', url: '/profile' })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({ message: 'user not found' })
  })

  it('GET /member: a missing membership is 404 { message }', async () => {
    const app = Fastify().withTypeProvider<ZodTypeProvider>()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.decorateRequest('company_id', '')
    app.decorate('requireCompanyScope', async (req: FastifyRequest, _reply: FastifyReply) => {
      req.company_id = COMPANY
    })
    app.decorate('requireRole', () => async () => {})
    const service = {} as AccessService
    const queries = { member: async () => undefined } as unknown as AccessQueries
    await app.register(accessRoutes, { service, queries })
    await app.ready()

    const res = await app.inject({
      method: 'GET',
      url: `/member?membership_id=${MEMBERSHIP}`,
    })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({ message: 'member not found' })
  })
})
