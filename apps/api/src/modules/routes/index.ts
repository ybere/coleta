import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { Db } from '../catalog/repository'
import { routesQueries } from './queries'
import { routesRoutes } from './routes'
import { createRoutesService } from './service'

export interface RoutesPluginOptions {
  db: Db
}

/**
 * Wires the Routes slice into one Fastify plugin: it builds the write `service` and the read `queries`
 * from the provided `db`, then registers the HTTP routes. Mount it at a prefix (server.ts → `/v1/routes`).
 */
export const routesPlugin: FastifyPluginAsyncZod<RoutesPluginOptions> = async (app, opts) => {
  const service = createRoutesService(opts.db)
  const queries = routesQueries(opts.db)
  await app.register(routesRoutes, { service, queries })
}
