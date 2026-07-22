import { fileURLToPath } from 'node:url'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import Fastify from 'fastify'
import {
  type FastifyPluginAsyncZod,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { createSecrets } from './auth/secrets'
import { createTokenService, type JwkSet } from './auth/token-service'
import { loadConfig } from './config'
import { createDb } from './db/client'
import { accessModule } from './modules/access'
import { type AuthModuleOptions, authModule } from './modules/auth'
import { devAuthModule } from './modules/auth/dev'
import { catalogPlugin } from './modules/catalog'
import type { Db } from './modules/catalog/repository'
import { createSessionAuthenticator } from './modules/identity/session-authenticator'
import { createDevMessaging } from './modules/messaging/dev-stub'
import type { MessagingPort } from './modules/messaging/port'
import { routesPlugin } from './modules/routes'
import { authPlugin } from './plugins/auth'
import { problemPlugin } from './plugins/problem'

/**
 * Builds the app from values passed in — it never reads the environment, so tests can construct any
 * configuration without touching process.env (see CLAUDE.md).
 */
export function buildApp(opts: {
  db?: Db
  /** Ed25519 keys that sign access tokens; `activeKid` picks the one that signs (the rest still verify). */
  jwtKeys: JwkSet
  activeKid: string
  /** Root of the pepper for stored hashes. Independent of the signing keys — they rotate differently. */
  hashSecret: string
  cookieSecure: boolean
  corsOrigins?: string[]
  /**
   * Omitted/null means "no way to reach a phone": requesting an OTP and creating an invite answer
   * `503 messaging_unavailable` and no code is generated or logged. `start()` wires the dev
   * stub outside production and NOTHING in production — the OTP-in-the-log stub must not exist
   * there (ADR-0006).
   */
  messaging?: MessagingPort | null
  /**
   * The auth module to mount at /v1/auth. Omitted means the production module — the safe default.
   * `start()` mounts devAuthModule (which also accepts the dev master code) ONLY outside production,
   * mirroring the messaging stub.
   */
  auth?: FastifyPluginAsyncZod<AuthModuleOptions>
  /** Hops to trust for X-Forwarded-For. False unless the deployment is behind a known proxy. */
  trustProxy?: boolean
}) {
  const app = Fastify({
    logger: false,
    trustProxy: opts.trustProxy ?? false,
  }).withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  /**
   * SECURITY, not tidiness. Fastify registers a text/plain parser by default, and text/plain is one of
   * the three CORS-"simple" content types — a request carrying it is NOT preflighted, so a cross-site
   * <form> could reach a cookie-authenticated endpoint without the browser ever consulting the CORS
   * allowlist. Removing the parser makes such a request a 415 before it reaches a handler, which is what
   * keeps the preflight the real gate. application/x-www-form-urlencoded and multipart have no parser to
   * begin with. See ADR-0005.
   */
  app.removeContentTypeParser('text/plain')

  // Registered before everything that can fail, so nothing leaves this API in another error shape.
  app.register(problemPlugin)

  // Registered first so a preflight is answered before anything else runs. The browser sends neither
  // Authorization nor the cookie on a preflight, which is exactly why CORS must not sit behind auth.
  app.register(cors, {
    // An explicit allowlist, never '*' — and with credentials on, the browser would refuse '*' anyway.
    origin: opts.corsOrigins ?? [],
    // PATCH/PUT/DELETE are here because the surface is resource-oriented (ADR-0008). None of them is
    // a CORS-"simple" method, so each one is preflighted — which is the gate doing its job, not a cost.
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Type'],
    // The web authenticates with an httpOnly cookie, so the browser must be told it may attach it.
    credentials: true,
    maxAge: 86_400,
  })
  app.register(cookie)

  app.get('/health', async () => ({ status: 'ok' }))

  // Everything below needs a database: a health-only app stays db-free.
  if (opts.db) {
    // Throws here if the key set is unusable — a boot failure, not a first-login failure.
    const tokens = createTokenService(opts.jwtKeys, opts.activeKid)
    const secrets = createSecrets(opts.hashSecret)
    const messaging = opts.messaging ?? null

    // The guard gets an authenticator, not a database: it authenticates credentials, it does not query.
    const sessions = createSessionAuthenticator({ db: opts.db, secrets })

    app.register(authPlugin, { tokens, sessions })
    app.register(opts.auth ?? authModule, {
      prefix: '/v1/auth',
      db: opts.db,
      tokens,
      secrets,
      messaging,
      cookieSecure: opts.cookieSecure,
    })
    // Invites are opaque tokens looked up by hash — no JWT involved, so no signing key here.
    app.register(accessModule, { prefix: '/v1/access', db: opts.db, secrets, messaging })
    app.register(catalogPlugin, { prefix: '/v1/catalog', db: opts.db })
    app.register(routesPlugin, { prefix: '/v1/routes', db: opts.db })
  }
  return app
}

// A top-level script: it reads the config once and passes the values down.
export async function start() {
  const config = loadConfig()
  const { db } = createDb(config.database)
  const app = buildApp({
    db,
    jwtKeys: config.auth.jwtKeys,
    activeKid: config.auth.activeKid,
    hashSecret: config.auth.hashSecret,
    cookieSecure: config.auth.cookieSecure,
    corsOrigins: config.server.corsOrigins,
    trustProxy: config.server.trustProxy,
    // The dev stub writes OTP codes to the log — anyone reading aggregated logs could sign in as
    // anyone, so it is wired ONLY outside production. In production messaging stays null until the
    // provider slice lands: the API boots, and login answers messaging_unavailable (ADR-0006).
    messaging: config.server.isProduction ? null : createDevMessaging((msg) => console.log(msg)),
    // Same reasoning as the stub: a module that also signs in with the dev master code must not
    // exist in production, so the ONLY place that ever mounts it is this line, gated on isProduction.
    auth: config.server.isProduction ? authModule : devAuthModule,
  })
  await app.listen({ port: config.server.port, host: '0.0.0.0' })
  // eslint-disable-next-line no-console
  console.log(`api listening on :${config.server.port}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
