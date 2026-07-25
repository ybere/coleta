import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { Secrets } from '../../auth/secrets'
import type { TokenService } from '../../auth/token-service'
import type { StoragePort } from '../../storage/port'
import type { Db } from '../catalog/repository'
import type { MessagingPort } from '../messaging/port'
import { authRoutes } from './routes'
import { createAuthService } from './service'

export interface AuthModuleOptions {
  db: Db
  /** Signs access tokens. */
  tokens: TokenService
  /** Mints and hashes the opaque credentials: session tokens and OTP codes. */
  secrets: Secrets
  /** Null in production until the provider slice lands — requesting a code refuses, nothing is logged. */
  messaging: MessagingPort | null
  /** Where the profile photo's bytes live. Reuses the shared storage core; auth owns its own policy. */
  storage: StoragePort
  cookieSecure: boolean
}

/**
 * Both auth modules share this body and this options interface; they differ ONLY in the master code
 * baked in. Keeping the code out of the options makes the production mistake inexpressable — no call
 * site can flip a field it should not.
 */
export const authModuleWith =
  (devOtpCode: string | null): FastifyPluginAsyncZod<AuthModuleOptions> =>
  async (app, opts) => {
    const service = createAuthService({
      db: opts.db,
      tokens: opts.tokens,
      secrets: opts.secrets,
      messaging: opts.messaging,
      storage: opts.storage,
      devOtpCode,
      now: () => new Date(),
    })
    await app.register(authRoutes, { service, cookieSecure: opts.cookieSecure })
  }

/**
 * The production module: only a really delivered code confirms. Mounted at /v1/auth by server.ts,
 * and the default of buildApp. The clock is real here and frozen in the tests.
 */
export const authModule = authModuleWith(null)
