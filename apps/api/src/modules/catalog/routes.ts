import {
  commandResult,
  createLocality,
  createProducer,
  describeLocality,
  describeProducer,
  localitiesQuery,
  localitiesResult,
  localityDetail,
  localityQuery,
  moveProducer,
  producerDetail,
  producerQuery,
  producersQuery,
  producersResult,
  setLocalityActive,
  setProducerActive,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import type { CatalogQueries } from './queries'
import type { CatalogService } from './service'

export interface CatalogRoutesOptions {
  service: CatalogService
  queries: CatalogQueries
}

/** Body returned when a detail query targets an id absent from the tenant (HTTP 404). */
const notFound = z.object({ message: z.string() })

/**
 * Registers the 11 Catalog routes under whatever prefix the caller mounts this plugin at (server.ts uses
 * `/v1/catalog`). The tenant ALWAYS comes from `req.company_id` (set by requireCompany), never the body/query.
 *
 * - Commands (POST): the body is validated against the command schema (the validator compiler returns 400
 *   on malformed input). The handler returns the service `CommandResult` with HTTP 200 — including
 *   `duplicate`/`rejected`: a domain rejection is NOT an HTTP error, the SDK parses it from the 2xx body.
 * - Queries (GET): the querystring is validated against the query schema; the handler returns the DTO with
 *   200. A missing detail resource is a genuine HTTP 404 (distinct from a domain `rejected`).
 */
export const catalogRoutes: FastifyPluginAsyncZod<CatalogRoutesOptions> = async (app, opts) => {
  const { service, queries } = opts

  app.post(
    '/create-producer',
    { schema: { body: createProducer, response: { 200: commandResult } } },
    (req) => service.createProducer(req.company_id, req.body),
  )

  app.post(
    '/describe-producer',
    { schema: { body: describeProducer, response: { 200: commandResult } } },
    (req) => service.describeProducer(req.company_id, req.body),
  )

  app.post(
    '/move-producer',
    { schema: { body: moveProducer, response: { 200: commandResult } } },
    (req) => service.moveProducer(req.company_id, req.body),
  )

  app.post(
    '/set-producer-active',
    { schema: { body: setProducerActive, response: { 200: commandResult } } },
    (req) => service.setProducerActive(req.company_id, req.body),
  )

  app.post(
    '/create-locality',
    { schema: { body: createLocality, response: { 200: commandResult } } },
    (req) => service.createLocality(req.company_id, req.body),
  )

  app.post(
    '/describe-locality',
    { schema: { body: describeLocality, response: { 200: commandResult } } },
    (req) => service.describeLocality(req.company_id, req.body),
  )

  app.post(
    '/set-locality-active',
    { schema: { body: setLocalityActive, response: { 200: commandResult } } },
    (req) => service.setLocalityActive(req.company_id, req.body),
  )

  app.get(
    '/producers',
    { schema: { querystring: producersQuery, response: { 200: producersResult } } },
    (req) => queries.listProducers(req.company_id, req.query),
  )

  app.get(
    '/producer',
    { schema: { querystring: producerQuery, response: { 200: producerDetail, 404: notFound } } },
    async (req, reply) => {
      const detail = await queries.getProducer(req.company_id, req.query.producer_id)
      if (!detail) return reply.code(404).send({ message: 'producer not found' })
      return detail
    },
  )

  app.get(
    '/localities',
    { schema: { querystring: localitiesQuery, response: { 200: localitiesResult } } },
    (req) => queries.listLocalities(req.company_id, req.query),
  )

  app.get(
    '/locality',
    { schema: { querystring: localityQuery, response: { 200: localityDetail, 404: notFound } } },
    async (req, reply) => {
      const detail = await queries.getLocality(req.company_id, req.query.locality_id)
      if (!detail) return reply.code(404).send({ message: 'locality not found' })
      return detail
    },
  )
}
