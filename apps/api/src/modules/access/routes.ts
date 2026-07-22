import {
  commandResult,
  createInvite,
  memberDetail,
  memberQuery,
  membersQuery,
  membersResult,
  resendInvite,
  setMembershipStatus,
  setRoles,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import type { AccessQueries } from './queries'
import type { AccessService } from './service'

export interface AccessRoutesOptions {
  service: AccessService
  queries: AccessQueries
}

const notFound = z.object({ message: z.string() })

/**
 * Team management: admin-only and company-scoped, every route. The one cross-tenant read the module
 * used to be imagined with — `my-companies` — is session-authenticated and therefore lives under
 * `/v1/auth` (the session cookie's Path), in the auth module.
 */
export const accessRoutes: FastifyPluginAsyncZod<AccessRoutesOptions> = async (
  app,
  { service, queries },
) => {
  const admin = [app.requireCompanyScope, app.requireRole('admin')]

  app.post(
    '/create-invite',
    { preHandler: admin, schema: { body: createInvite, response: { 200: commandResult } } },
    (req) => service.createInvite(req.company_id, req.body),
  )

  app.post(
    '/resend-invite',
    { preHandler: admin, schema: { body: resendInvite, response: { 200: commandResult } } },
    (req) => service.resendInvite(req.company_id, req.body),
  )

  app.post(
    '/set-roles',
    { preHandler: admin, schema: { body: setRoles, response: { 200: commandResult } } },
    (req) => service.setRoles(req.company_id, req.body),
  )

  app.post(
    '/set-membership-status',
    { preHandler: admin, schema: { body: setMembershipStatus, response: { 200: commandResult } } },
    (req) => service.setMembershipStatus(req.company_id, req.body),
  )

  app.get(
    '/members',
    { preHandler: admin, schema: { querystring: membersQuery, response: { 200: membersResult } } },
    (req) => queries.members(req.company_id, req.query),
  )

  app.get(
    '/member',
    {
      preHandler: admin,
      schema: { querystring: memberQuery, response: { 200: memberDetail, 404: notFound } },
    },
    async (req, reply) => {
      const detail = await queries.member(req.company_id, req.query.membership_id)
      if (!detail) return reply.code(404).send({ message: 'member not found' })
      return detail
    },
  )
}
