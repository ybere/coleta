import {
  createRoute,
  patchRoute,
  resourceParams,
  routeChangelogQuery,
  routeChangelogResult,
  routeFormOptions,
  routeModelResult,
  routeRosterQuery,
  routeRosterResult,
  routesListQuery,
  routesListResult,
  setRouteLocalities,
  setRouteQuality,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { reject } from '../../lib/domain-error'
import type { RoutesQueries } from './queries'
import type { RoutesService } from './service'

export interface RoutesRoutesOptions {
  service: RoutesService
  queries: RoutesQueries
}

/**
 * The Routes resources. Writes AND reads are admin-only: the driver never reads the route MODEL over
 * HTTP — the future sync pull delivers the resolved roster to the app instead.
 *
 * `GET /{id}` IS the model: the editor used to receive the same route a second time, in raw ids, and
 * that duplicate field is gone (ADR-0008). What remains route-independent — the weekday, driver and
 * locality options — is its own collection, `/form-options`.
 */
export const routesRoutes: FastifyPluginAsyncZod<RoutesRoutesOptions> = async (app, opts) => {
  const { service, queries } = opts
  const admin = [app.requireCompanyScope, app.requireRole('admin')]

  const modelOf = async (companyId: string, id: string) => {
    const model = await queries.model(companyId, id)
    if (!model) reject('route not found')
    return model
  }

  app.post(
    '/',
    {
      preHandler: admin,
      schema: { body: createRoute, response: { 200: routeModelResult, 201: routeModelResult } },
    },
    async (req, reply) => {
      const { created } = await service.createRoute(req.company_id, req.body)
      const model = await modelOf(req.company_id, req.body.id)
      return reply
        .code(created ? 201 : 200)
        .header('location', `${req.url.replace(/\/$/, '')}/${req.body.id}`)
        .send(model)
    },
  )

  /**
   * Registered BEFORE `/:id`: a static segment and a parameter compete for the same position, and
   * `form-options` is not a uuid — the param schema would 400 it.
   */
  app.get(
    '/form-options',
    { preHandler: admin, schema: { response: { 200: routeFormOptions } } },
    (req) => queries.formOptions(req.company_id),
  )

  app.get(
    '/',
    {
      preHandler: admin,
      schema: { querystring: routesListQuery, response: { 200: routesListResult } },
    },
    (req) => queries.list(req.company_id, req.query),
  )

  app.get(
    '/:id',
    { preHandler: admin, schema: { params: resourceParams, response: { 200: routeModelResult } } },
    (req) => modelOf(req.company_id, req.params.id),
  )

  app.patch(
    '/:id',
    {
      preHandler: admin,
      schema: { params: resourceParams, body: patchRoute, response: { 200: routeModelResult } },
    },
    async (req) => {
      await service.patchRoute(req.company_id, req.params.id, req.body)
      return modelOf(req.company_id, req.params.id)
    },
  )

  app.put(
    '/:id/localities',
    {
      preHandler: admin,
      schema: {
        params: resourceParams,
        body: setRouteLocalities,
        response: { 200: routeModelResult },
      },
    },
    async (req) => {
      await service.setLocalities(req.company_id, req.params.id, req.body)
      return modelOf(req.company_id, req.params.id)
    },
  )

  app.put(
    '/:id/quality',
    {
      preHandler: admin,
      schema: {
        params: resourceParams,
        body: setRouteQuality,
        response: { 200: routeModelResult },
      },
    },
    async (req) => {
      await service.setQuality(req.company_id, req.params.id, req.body)
      return modelOf(req.company_id, req.params.id)
    },
  )

  app.get(
    '/:id/changelog',
    {
      preHandler: admin,
      schema: {
        params: resourceParams,
        querystring: routeChangelogQuery,
        response: { 200: routeChangelogResult },
      },
    },
    async (req) => {
      const log = await queries.changelog(req.company_id, req.params.id, req.query)
      if (!log) reject('route not found')
      return log
    },
  )

  app.get(
    '/:id/roster',
    {
      preHandler: admin,
      schema: {
        params: resourceParams,
        querystring: routeRosterQuery,
        response: { 200: routeRosterResult },
      },
    },
    async (req) => {
      const roster = await queries.roster(req.company_id, req.params.id)
      if (!roster) reject('route not found')
      return roster
    },
  )
}
