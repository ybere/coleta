import { companyDetail, logoUploadGrant, startLogoUpload } from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { CompanyService } from './service'

export interface CompanyRoutesOptions {
  service: CompanyService
}

/**
 * The company resources, mounted at `/v1/companies`. The addressable resource is `current`: the access
 * token already pins exactly one company, so an id in the path would be redundant — and a second id
 * there would be a tenant the token does not authorise. `sessions/current` in the auth surface is the
 * same shape (ADR-0008).
 *
 * Reading the company is open to any member (the logo is on every screen); changing it is admin-only.
 * These routes are this domain's own — deliberately not shared with the avatar's or the library's upload
 * routes — so the logo's format rules can evolve without touching theirs.
 */
export const companyRoutes: FastifyPluginAsyncZod<CompanyRoutesOptions> = async (app, opts) => {
  const { service } = opts

  const admin = [app.requireCompanyScope, app.requireRole('admin')]
  const member = app.requireCompanyScope

  app.get('/current', { preHandler: member, schema: { response: { 200: companyDetail } } }, (req) =>
    service.detail(req.company_id),
  )

  app.post(
    '/current/logo/uploads',
    {
      preHandler: admin,
      schema: { body: startLogoUpload, response: { 201: logoUploadGrant } },
    },
    async (req, reply) => {
      const grant = await service.startLogoUpload(req.company_id, req.body.content_type)
      return reply.code(201).send(grant)
    },
  )

  /** Verifies the bytes landed and flips the logo to available/failed, answering with the fresh company. */
  app.post(
    '/current/logo/completion',
    { preHandler: admin, schema: { response: { 200: companyDetail } } },
    (req) => service.completeLogoUpload(req.company_id),
  )

  app.delete('/current/logo', { preHandler: admin }, async (req, reply) => {
    await service.deleteLogo(req.company_id)
    return reply.code(204).send()
  })
}
