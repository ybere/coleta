import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { Tokens } from '../../auth/tokens'
import type { Db } from '../catalog/repository'
import type { MessagingPort } from '../messaging/port'
import { authRoutes } from './routes'
import { createAuthService } from './service'

export interface AuthModuleOptions {
  db: Db
  tokens: Tokens
  /** Null in production until the provider slice lands — request-otp rejects, nothing is logged. */
  messaging: MessagingPort | null
  cookieSecure: boolean
}

/** Mounted at /v1/auth by server.ts. The clock is real here and frozen in the tests. */
export const authModule: FastifyPluginAsyncZod<AuthModuleOptions> = async (app, opts) => {
  const service = createAuthService({
    db: opts.db,
    tokens: opts.tokens,
    messaging: opts.messaging,
    now: () => new Date(),
  })
  await app.register(authRoutes, { service, cookieSecure: opts.cookieSecure })
}

export { convertPendingInvites } from './service'
