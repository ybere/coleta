import {
  createLocality,
  createProducer,
  localitiesQuery,
  localitiesResult,
  localityDetail,
  patchLocality,
  patchProducer,
  producerDetail,
  producersQuery,
  producersResult,
  resourceParams,
  setActive,
  setProducerLocality,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { reject } from '../../lib/domain-error'
import type { CatalogQueries } from './queries'
import type { CatalogService } from './service'

export interface CatalogRoutesOptions {
  service: CatalogService
  queries: CatalogQueries
}

/**
 * The Catalog resources, mounted at whatever prefix the caller chooses (server.ts uses `/v1/catalog`).
 * The tenant ALWAYS comes from `req.company_id` (set by requireCompanyScope), never from the URL or body.
 *
 * - `POST` creates and answers 201 with the new resource and a `Location`. Re-posting an id that already
 *   exists answers 200 with the existing resource: a retry is a success, not a conflict (ADR-0008).
 * - `PATCH` edits the attributes that do NOT version the composition.
 * - `PUT` on a sub-resource states a desired end state for the parts that DO version it, which is why
 *   they are separate: a single request cannot both rename a producer and move it between localities.
 * - Every failure leaves as `application/problem+json`, shaped by the problem plugin.
 */
export const catalogRoutes: FastifyPluginAsyncZod<CatalogRoutesOptions> = async (app, opts) => {
  const { service, queries } = opts

  // Writes are admin-only; reads are open to ANY active member, because the driver reads the catalog.
  const admin = [app.requireCompanyScope, app.requireRole('admin')]
  const member = app.requireCompanyScope

  const producerOf = async (companyId: string, id: string) => {
    const detail = await queries.getProducer(companyId, id)
    if (!detail) reject('producer not found')
    return detail
  }

  const localityOf = async (companyId: string, id: string) => {
    const detail = await queries.getLocality(companyId, id)
    if (!detail) reject('locality not found')
    return detail
  }

  app.post(
    '/producers',
    {
      preHandler: admin,
      schema: { body: createProducer, response: { 200: producerDetail, 201: producerDetail } },
    },
    async (req, reply) => {
      const { created } = await service.createProducer(req.company_id, req.body)
      const detail = await producerOf(req.company_id, req.body.id)
      // `req.url` IS the collection URL, so the Location stays correct wherever the plugin is mounted.
      return reply
        .code(created ? 201 : 200)
        .header('location', `${req.url}/${req.body.id}`)
        .send(detail)
    },
  )

  app.patch(
    '/producers/:id',
    {
      preHandler: admin,
      schema: { params: resourceParams, body: patchProducer, response: { 200: producerDetail } },
    },
    async (req) => {
      await service.patchProducer(req.company_id, req.params.id, req.body)
      return producerOf(req.company_id, req.params.id)
    },
  )

  app.put(
    '/producers/:id/locality',
    {
      preHandler: admin,
      schema: {
        params: resourceParams,
        body: setProducerLocality,
        response: { 200: producerDetail },
      },
    },
    async (req) => {
      await service.setProducerLocality(req.company_id, req.params.id, req.body)
      return producerOf(req.company_id, req.params.id)
    },
  )

  app.put(
    '/producers/:id/active',
    {
      preHandler: admin,
      schema: { params: resourceParams, body: setActive, response: { 200: producerDetail } },
    },
    async (req) => {
      await service.setProducerActive(req.company_id, req.params.id, req.body)
      return producerOf(req.company_id, req.params.id)
    },
  )

  app.post(
    '/localities',
    {
      preHandler: admin,
      schema: { body: createLocality, response: { 200: localityDetail, 201: localityDetail } },
    },
    async (req, reply) => {
      const { created } = await service.createLocality(req.company_id, req.body)
      const detail = await localityOf(req.company_id, req.body.id)
      return reply
        .code(created ? 201 : 200)
        .header('location', `${req.url}/${req.body.id}`)
        .send(detail)
    },
  )

  app.patch(
    '/localities/:id',
    {
      preHandler: admin,
      schema: { params: resourceParams, body: patchLocality, response: { 200: localityDetail } },
    },
    async (req) => {
      await service.patchLocality(req.company_id, req.params.id, req.body)
      return localityOf(req.company_id, req.params.id)
    },
  )

  app.put(
    '/localities/:id/active',
    {
      preHandler: admin,
      schema: { params: resourceParams, body: setActive, response: { 200: localityDetail } },
    },
    async (req) => {
      await service.setLocalityActive(req.company_id, req.params.id, req.body)
      return localityOf(req.company_id, req.params.id)
    },
  )

  app.get(
    '/producers',
    {
      preHandler: member,
      schema: { querystring: producersQuery, response: { 200: producersResult } },
    },
    (req) => queries.listProducers(req.company_id, req.query),
  )

  app.get(
    '/producers/:id',
    { preHandler: member, schema: { params: resourceParams, response: { 200: producerDetail } } },
    (req) => producerOf(req.company_id, req.params.id),
  )

  app.get(
    '/localities',
    {
      preHandler: member,
      schema: { querystring: localitiesQuery, response: { 200: localitiesResult } },
    },
    (req) => queries.listLocalities(req.company_id, req.query),
  )

  app.get(
    '/localities/:id',
    { preHandler: member, schema: { params: resourceParams, response: { 200: localityDetail } } },
    (req) => localityOf(req.company_id, req.params.id),
  )
}
