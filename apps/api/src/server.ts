import { fileURLToPath } from 'node:url'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import Fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { createTokens } from './auth/tokens'
import { loadConfig } from './config'
import { createDb } from './db/client'
import { catalogPlugin } from './modules/catalog'
import type { Db } from './modules/catalog/repository'
import { authPlugin } from './plugins/auth'

/**
 * Builds the app from values passed in — it never reads the environment, so tests can construct any
 * configuration without touching process.env (see CLAUDE.md).
 */
export function buildApp(opts: {
  db?: Db
  authSecret: string
  cookieSecure?: boolean
  corsOrigins?: string[]
  isProduction?: boolean
}) {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  // Registered first so a preflight is answered before anything else runs. The browser sends no
  // Authorization on a preflight, which is exactly why CORS must not sit behind an auth check.
  app.register(cors, {
    // An explicit allowlist, never '*': the header is echoed back only for an origin that matches.
    origin: opts.corsOrigins ?? [],
    // Every verb the SDK can issue (see packages/sdk/src/http.ts) — a method missing here is one the
    // browser refuses at the preflight, before the route is ever reached.
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    // Exactly what the SDK sends (see packages/sdk/src/http.ts).
    allowedHeaders: ['Content-Type', 'Authorization'],
    // Deliberately NOT enabled: the SDK authenticates with a Bearer token, not a cookie, so the browser
    // has no credentials to attach. Turning this on would also make CSRF a concern we do not have today.
    credentials: false,
    // Let the browser cache the preflight for a day instead of re-asking before every command.
    maxAge: 86_400,
  })
  // Parses the `coleta_session` cookie the web sends; the app carries the same token as a Bearer instead.
  app.register(cookie)
  app.get('/health', async () => ({ status: 'ok' }))
  // The guards and the Catalog slice both need a database. A health-only app (used by the boot and CORS
  // suites) stays db-free — and free of auth, which has nothing to authenticate against without it.
  if (opts.db) {
    const db = opts.db
    const tokens = createTokens(opts.authSecret)
    app.register(authPlugin, { db, tokens })
    // requireCompany is what replaces dev-auth's injection: it reads the tenant from the access token and
    // sets req.company_id for every Catalog route. Per-route role enforcement (requireRole) is a later
    // slice; the guard is wired here at the slice boundary so the routes stay unaware of authentication.
    app.register(
      async (scope) => {
        scope.addHook('preHandler', scope.requireCompany)
        await scope.register(catalogPlugin, { db })
      },
      { prefix: '/v1/catalog' },
    )
  }
  return app
}

// A top-level script: it reads the config once and passes the values down.
export async function start() {
  const config = loadConfig()
  const { db } = createDb(config.database)
  const app = buildApp({
    db,
    authSecret: config.auth.tokenSecret,
    cookieSecure: config.auth.cookieSecure,
    corsOrigins: config.server.corsOrigins,
    isProduction: config.server.isProduction,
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
