import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { devAuth } from './plugins/dev-auth'

export function buildApp() {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  app.register(devAuth)
  app.get('/health', async () => ({ status: 'ok' }))
  if (process.env.NODE_ENV !== 'production') {
    app.get('/dev/context', async (req) => ({ company_id: req.company_id, roles: req.roles }))
  }
  return app
}

export async function start() {
  const app = buildApp()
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
