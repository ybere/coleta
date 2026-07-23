import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { StoragePort } from './port'
import { mediaQueries } from './queries'
import type { Db } from './repository'
import { mediaRoutes } from './routes'
import { createMediaService } from './service'

export interface MediaPluginOptions {
  db: Db
  storage: StoragePort
}

/**
 * Wires the Media slice into one Fastify plugin: it builds the write `service` (which holds the injected
 * `StoragePort`) and the read `queries` from `db`, then registers the HTTP routes. Mounted at `/v1/media`.
 */
export const mediaPlugin: FastifyPluginAsyncZod<MediaPluginOptions> = async (app, opts) => {
  const service = createMediaService({ db: opts.db, storage: opts.storage })
  const queries = mediaQueries(opts.db)
  await app.register(mediaRoutes, { service, queries })
}
