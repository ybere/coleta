import { createAccessClient } from './access'
import { createAuthClient } from './auth'
import { createCatalogClient } from './catalog'
import { createCollectionClient } from './collection'
import { createCompaniesClient } from './companies'
import { createHttp, type SdkConfig } from './http'
import { createMediaClient } from './media'
import { createRoutesClient } from './routes'

export function createSdk(config: SdkConfig) {
  const http = createHttp(config)
  return {
    catalog: createCatalogClient(http),
    collection: createCollectionClient(http),
    routes: createRoutesClient(http),
    auth: createAuthClient(http),
    access: createAccessClient(http),
    companies: createCompaniesClient(http),
    media: createMediaClient(http),
    /** Exposed so the app can read the current company/roles and hand the session token to storage. */
    tokens: http.tokens,
  }
}
export type Sdk = ReturnType<typeof createSdk>
export type { CatalogClient } from './catalog'
export type { CollectionClient } from './collection'
export type { CompaniesClient } from './companies'
export type { SdkConfig } from './http'
export { SdkError } from './http'
export type { MediaClient } from './media'
export type { RoutesClient } from './routes'
export { createMemoryTokenStore, type TokenStore } from './tokens'
