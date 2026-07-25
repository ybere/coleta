import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { StoragePort } from '../../storage/port'
import type { Db } from '../catalog/repository'
import { companyRoutes } from './routes'
import { createCompanyService } from './service'

export interface CompanyPluginOptions {
  db: Db
  /** Where the logo's bytes live — the same port the media library and the profile photo use. */
  storage: StoragePort
}

/**
 * Wires the company slice into one Fastify plugin. Mounted at `/v1/companies` by server.ts.
 */
export const companiesPlugin: FastifyPluginAsyncZod<CompanyPluginOptions> = async (app, opts) => {
  const service = createCompanyService({
    db: opts.db,
    storage: opts.storage,
    now: () => new Date(),
  })
  await app.register(companyRoutes, { service })
}
