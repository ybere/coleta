import {
  createMediaAsset,
  mediaAsset,
  mediaAssetsQuery,
  mediaAssetsResult,
  patchMediaAsset,
  resourceParams,
  startUpload,
  uploadGrant,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { reject } from '../../lib/domain-error'
import type { MediaQueries } from './queries'
import type { MediaService } from './service'

export interface MediaRoutesOptions {
  service: MediaService
  queries: MediaQueries
}

/**
 * The Media resources, mounted at `/v1/media`. The aggregate is the plural collection `/assets`; the
 * bytes travel out-of-band through the presigned upload lane, never through these handlers. The tenant
 * ALWAYS comes from `req.company_id`, never the URL or body.
 *
 * Roles split by intent: capturing evidence is a FIELD action (a driver registers an asset and uploads
 * its bytes), so create/upload/completion and reading a referenced asset are open to any member.
 * Browsing and curating the Library (list, rename, delete) is admin-only.
 */
export const mediaRoutes: FastifyPluginAsyncZod<MediaRoutesOptions> = async (app, opts) => {
  const { service, queries } = opts

  const admin = [app.requireCompanyScope, app.requireRole('admin')]
  const member = app.requireCompanyScope

  const assetOf = async (companyId: string, id: string) => {
    const asset = await queries.getAsset(companyId, id)
    if (!asset) reject('media not found')
    return asset
  }

  app.post(
    '/assets',
    {
      preHandler: member,
      schema: { body: createMediaAsset, response: { 200: mediaAsset, 201: mediaAsset } },
    },
    async (req, reply) => {
      const { created } = await service.createAsset(req.company_id, req.body)
      const asset = await assetOf(req.company_id, req.body.id)
      return reply
        .code(created ? 201 : 200)
        .header('location', `${req.url}/${req.body.id}`)
        .send(asset)
    },
  )

  app.post(
    '/assets/:id/uploads',
    {
      preHandler: member,
      schema: { params: resourceParams, body: startUpload, response: { 201: uploadGrant } },
    },
    async (req, reply) => {
      const grant = await service.startUpload(req.company_id, req.params.id, req.body)
      return reply.code(201).send(grant)
    },
  )

  app.post(
    '/assets/:id/completion',
    { preHandler: member, schema: { params: resourceParams, response: { 200: mediaAsset } } },
    async (req) => {
      await service.completeUpload(req.company_id, req.params.id)
      return assetOf(req.company_id, req.params.id)
    },
  )

  app.patch(
    '/assets/:id',
    {
      preHandler: admin,
      schema: { params: resourceParams, body: patchMediaAsset, response: { 200: mediaAsset } },
    },
    async (req) => {
      await service.patchName(req.company_id, req.params.id, req.body)
      return assetOf(req.company_id, req.params.id)
    },
  )

  app.delete(
    '/assets/:id',
    { preHandler: admin, schema: { params: resourceParams } },
    async (req, reply) => {
      await service.deleteAsset(req.company_id, req.params.id)
      return reply.code(204).send()
    },
  )

  app.get(
    '/assets',
    {
      preHandler: admin,
      schema: { querystring: mediaAssetsQuery, response: { 200: mediaAssetsResult } },
    },
    (req) => queries.listAssets(req.company_id, req.query),
  )

  app.get(
    '/assets/:id',
    { preHandler: member, schema: { params: resourceParams, response: { 200: mediaAsset } } },
    (req) => assetOf(req.company_id, req.params.id),
  )

  /**
   * Serves the binary by redirecting to a short-lived presigned GET — the API never streams the bytes.
   * The id in the path is the ONE exception to ids-out-of-path in the architecture, because it IS a
   * binary fetch (ADR-0008). No response schema: a 302 carries no body to encode.
   */
  app.get(
    '/assets/:id/content',
    { preHandler: member, schema: { params: resourceParams } },
    async (req, reply) => {
      const grant = await service.downloadUrl(req.company_id, req.params.id)
      return reply.redirect(grant.url)
    },
  )
}
