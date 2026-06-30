import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { createDb } from './db/client'
import { catalogPlugin } from './modules/catalog'
import type { Db } from './modules/catalog/repository'
import { devAuth } from './plugins/dev-auth'

export function buildApp(opts?: { db?: Db }) {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  app.register(devAuth)
  app.get('/health', async () => ({ status: 'ok' }))
  if (process.env.NODE_ENV !== 'production') {
    app.get('/dev/context', async (req) => ({ company_id: req.company_id, roles: req.roles }))
  }
  // Mount the Catalog slice only when a db is provided (after dev-auth, so req.company_id is set). The
  // health-only `buildApp()` stays db-free. `createDb` is called lazily in `start()`/tests, never at import.
  if (opts?.db) {
    app.register(catalogPlugin, { prefix: '/v1/catalog', db: opts.db })
  }
  return app
}

export async function start() {
  const { db } = createDb()
  const app = buildApp({ db })
  const port = Number(process.env.PORT ?? 3000)
  await app.listen({ port, host: '0.0.0.0' })
  // eslint-disable-next-line no-console
  console.log(`api listening on :${port}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
