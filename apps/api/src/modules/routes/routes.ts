import {
  commandResult,
  composeRouteLocalities,
  configureRouteQuality,
  createRoute,
  describeRoute,
  routeChangelogQuery,
  routeChangelogResult,
  routeEditorQuery,
  routeEditorResult,
  routeModelQuery,
  routeModelResult,
  routeRosterQuery,
  routeRosterResult,
  routesListQuery,
  routesListResult,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import type { RoutesQueries } from './queries'
import type { RoutesService } from './service'

export interface RoutesRoutesOptions {
  service: RoutesService
  queries: RoutesQueries
}

const notFound = z.object({ message: z.string() })

/**
 * Registers the 9 Routes endpoints. Commands AND queries are admin-only: the driver never reads the
 * route MODEL over HTTP — the future sync pull delivers the resolved roster to the app instead.
 */
export const routesRoutes: FastifyPluginAsyncZod<RoutesRoutesOptions> = async (app, opts) => {
  const { service, queries } = opts
  const admin = [app.requireCompanyScope, app.requireRole('admin')]

  app.post(
    '/create',
    { preHandler: admin, schema: { body: createRoute, response: { 200: commandResult } } },
    (req) => service.createRoute(req.company_id, req.body),
  )
  app.post(
    '/describe',
    { preHandler: admin, schema: { body: describeRoute, response: { 200: commandResult } } },
    (req) => service.describeRoute(req.company_id, req.body),
  )
  app.post(
    '/compose-localities',
    {
      preHandler: admin,
      schema: { body: composeRouteLocalities, response: { 200: commandResult } },
    },
    (req) => service.composeLocalities(req.company_id, req.body),
  )
  app.post(
    '/configure-quality',
    {
      preHandler: admin,
      schema: { body: configureRouteQuality, response: { 200: commandResult } },
    },
    (req) => service.configureQuality(req.company_id, req.body),
  )

  app.get(
    '/list',
    {
      preHandler: admin,
      schema: { querystring: routesListQuery, response: { 200: routesListResult } },
    },
    (req) => queries.list(req.company_id, req.query),
  )
  app.get(
    '/editor',
    {
      preHandler: admin,
      schema: {
        querystring: routeEditorQuery,
        response: { 200: routeEditorResult, 404: notFound },
      },
    },
    async (req, reply) => {
      const editor = await queries.editor(req.company_id, req.query)
      if (!editor) return reply.code(404).send({ message: 'route not found' })
      return editor
    },
  )
  app.get(
    '/model',
    {
      preHandler: admin,
      schema: { querystring: routeModelQuery, response: { 200: routeModelResult, 404: notFound } },
    },
    async (req, reply) => {
      const model = await queries.model(req.company_id, req.query.route_id)
      if (!model) return reply.code(404).send({ message: 'route not found' })
      return model
    },
  )
  app.get(
    '/changelog',
    {
      preHandler: admin,
      schema: {
        querystring: routeChangelogQuery,
        response: { 200: routeChangelogResult, 404: notFound },
      },
    },
    async (req, reply) => {
      const log = await queries.changelog(req.company_id, req.query)
      if (!log) return reply.code(404).send({ message: 'route not found' })
      return log
    },
  )
  app.get(
    '/roster',
    {
      preHandler: admin,
      schema: {
        querystring: routeRosterQuery,
        response: { 200: routeRosterResult, 404: notFound },
      },
    },
    async (req, reply) => {
      const roster = await queries.roster(req.company_id, req.query)
      if (!roster) return reply.code(404).send({ message: 'route not found' })
      return roster
    },
  )
}
