import { fileURLToPath } from 'node:url'
import cors from '@fastify/cors'
import Fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { type DevAuthConfig, loadConfig } from './config'
import { createDb } from './db/client'
import { catalogPlugin } from './modules/catalog'
import type { Db } from './modules/catalog/repository'
import { devAuth } from './plugins/dev-auth'

/**
 * Builds the app from values passed in — it never reads the environment, so tests can construct any
 * configuration without touching process.env (see CLAUDE.md).
 */
export function buildApp(opts: {
  db?: Db
  devAuth: DevAuthConfig
  isProduction?: boolean
  corsOrigins?: string[]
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
  app.register(devAuth, opts.devAuth)
  app.get('/health', async () => ({ status: 'ok' }))
  if (!opts.isProduction) {
    app.get('/dev/context', async (req) => ({ company_id: req.company_id, roles: req.roles }))
  }
  // Mount the Catalog slice only when a db is provided (after dev-auth, so req.company_id is set). A
  // health-only app stays db-free. `createDb` is called in `start()`/tests, never at import.
  if (opts.db) {
    app.register(catalogPlugin, { prefix: '/v1/catalog', db: opts.db })
  }
  return app
}

// A top-level script: it reads the config once and passes the values down.
export async function start() {
  const config = loadConfig()
  // dev-auth injects a fixed tenant on every request, so booting it in production would serve every caller
  // as the same company. The config withholds it there, and there is no real auth slice yet: refuse to run.
  if (!config.devAuth) {
    throw new Error(
      'No authentication strategy: dev-auth is withheld in production and the real auth slice does not exist yet.',
    )
  }
  const { db } = createDb(config.database)
  const app = buildApp({
    db,
    devAuth: config.devAuth,
    isProduction: config.server.isProduction,
    corsOrigins: config.server.corsOrigins,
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
