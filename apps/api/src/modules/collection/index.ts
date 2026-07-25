import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { Db } from '../catalog/repository'
import { collectionQueries } from './queries'
import { collectionRoutes } from './routes'
import { createCollectionService } from './service'

export interface CollectionPluginOptions {
  db: Db
}

/**
 * Wires the Collection slice into one Fastify plugin: the write `service` and the read `queries` are
 * built from the provided `db`, then the HTTP routes are registered. Mount it at a prefix
 * (server.ts → `/v1/collection`).
 */
export const collectionPlugin: FastifyPluginAsyncZod<CollectionPluginOptions> = async (
  app,
  opts,
) => {
  const service = createCollectionService(opts.db)
  const queries = collectionQueries(opts.db)
  await app.register(collectionRoutes, { service, queries })
}
