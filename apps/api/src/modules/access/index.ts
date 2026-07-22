import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { Secrets } from '../../auth/secrets'
import type { Db } from '../catalog/repository'
import type { MessagingPort } from '../messaging/port'
import { accessQueries } from './queries'
import { accessRoutes } from './routes'
import { createAccessService } from './service'

export interface AccessModuleOptions {
  db: Db
  secrets: Secrets
  /** Null in production until the provider slice lands — invites reject, nothing is logged. */
  messaging: MessagingPort | null
}

export const accessModule: FastifyPluginAsyncZod<AccessModuleOptions> = async (app, opts) => {
  const now = () => new Date()
  const service = createAccessService({
    db: opts.db,
    secrets: opts.secrets,
    messaging: opts.messaging,
    now,
  })
  await app.register(accessRoutes, { service, queries: accessQueries(opts.db, now) })
}
