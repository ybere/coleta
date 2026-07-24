import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { StoragePort } from '../../storage/port'
import { createStorageService } from '../../storage/service'
import { mediaQueries } from './queries'
import type { Db } from './repository'
import { mediaRoutes } from './routes'
import { createMediaService } from './service'

export interface MediaPluginOptions {
  db: Db
  storage: StoragePort
}

/**
 * Wires the media LIBRARY slice into one Fastify plugin: it wraps the raw `StoragePort` in the shared
 * `createStorageService` (key minting, presigning, verification), builds the write `service` and the read
 * `queries` from `db`, then registers the HTTP routes. Mounted at `/v1/media`.
 */
export const mediaPlugin: FastifyPluginAsyncZod<MediaPluginOptions> = async (app, opts) => {
  const service = createMediaService({
    db: opts.db,
    storage: createStorageService(opts.storage),
  })
  const queries = mediaQueries(opts.db)
  await app.register(mediaRoutes, { service, queries })
}
