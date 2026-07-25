import {
  createdResource,
  createInvite,
  memberDetail,
  membersQuery,
  membersResult,
  resourceParams,
  setActive,
  setMemberRoles,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { reject } from '../../lib/domain-error'
import type { AccessQueries } from './queries'
import type { AccessService } from './service'

export interface AccessRoutesOptions {
  service: AccessService
  queries: AccessQueries
}

/**
 * Team management: admin-only and company-scoped, every route. The one cross-tenant read the module
 * used to be imagined with — the user's companies — is session-authenticated and therefore lives
 * under `/v1/auth` (the session cookie's Path), in the auth module.
 *
 * Resending an invite is the one place a verb survives in a path. It is neither a creation (nothing
 * new exists afterwards) nor a state (`resent: true` would be a lie the moment it is read), so
 * `POST /invites/{id}/resend` says what happens; 202 says the message was handed to the provider.
 */
export const accessRoutes: FastifyPluginAsyncZod<AccessRoutesOptions> = async (
  app,
  { service, queries },
) => {
  const admin = [app.requireCompanyScope, app.requireRole('admin')]

  const memberOf = async (companyId: string, id: string) => {
    const detail = await queries.member(companyId, id)
    if (!detail) reject('membership not found')
    return detail
  }

  app.post(
    '/invites',
    {
      preHandler: admin,
      schema: { body: createInvite, response: { 200: createdResource, 201: createdResource } },
    },
    async (req, reply) => {
      const { created } = await service.createInvite(req.company_id, req.body)
      // An invite has no representation to GET — it is a credential in flight — so the 201 carries
      // its id and nothing more.
      return reply
        .code(created ? 201 : 200)
        .header('location', `${req.url}/${req.body.id}`)
        .send({ id: req.body.id })
    },
  )

  app.post(
    '/invites/:id/resend',
    // No `response` schema: a 202 has no body to serialize.
    { preHandler: admin, schema: { params: resourceParams } },
    async (req, reply) => {
      await service.resendInvite(req.company_id, req.params.id)
      return reply.code(202).send()
    },
  )

  app.put(
    '/members/:id/roles',
    {
      preHandler: admin,
      schema: { params: resourceParams, body: setMemberRoles, response: { 200: memberDetail } },
    },
    async (req) => {
      await service.setMemberRoles(req.company_id, req.params.id, req.body)
      return memberOf(req.company_id, req.params.id)
    },
  )

  app.put(
    '/members/:id/active',
    {
      preHandler: admin,
      schema: { params: resourceParams, body: setActive, response: { 200: memberDetail } },
    },
    async (req) => {
      await service.setMembershipActive(req.company_id, req.params.id, req.body)
      return memberOf(req.company_id, req.params.id)
    },
  )

  app.get(
    '/members',
    { preHandler: admin, schema: { querystring: membersQuery, response: { 200: membersResult } } },
    (req) => queries.members(req.company_id, req.query),
  )

  app.get(
    '/members/:id',
    { preHandler: admin, schema: { params: resourceParams, response: { 200: memberDetail } } },
    (req) => memberOf(req.company_id, req.params.id),
  )
}
