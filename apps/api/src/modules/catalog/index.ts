import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { catalogQueries } from './queries'
import type { Db } from './repository'
import { catalogRoutes } from './routes'
import { createCatalogService } from './service'

export interface CatalogPluginOptions {
  db: Db
}

/**
 * Wires the Catalog slice into one Fastify plugin: it builds the write `service` and the read `queries`
 * from the provided `db`, then registers the HTTP routes. Mount it at a prefix (server.ts → `/v1/catalog`).
 */
export const catalogPlugin: FastifyPluginAsyncZod<CatalogPluginOptions> = async (app, opts) => {
  const service = createCatalogService(opts.db)
  const queries = catalogQueries(opts.db)
  await app.register(catalogRoutes, { service, queries })
}
