import { createAccessClient } from './access'
import { createAuthClient } from './auth'
import { createCatalogClient } from './catalog'
import { createHttp, type SdkConfig } from './http'
import { createRoutesClient } from './routes'

export function createSdk(config: SdkConfig) {
  const http = createHttp(config)
  return {
    catalog: createCatalogClient(http),
    routes: createRoutesClient(http),
    auth: createAuthClient(http),
    access: createAccessClient(http),
    /** Exposed so the app can read the current company/roles and hand the session token to storage. */
    tokens: http.tokens,
  }
}
export type Sdk = ReturnType<typeof createSdk>
export type { CatalogClient } from './catalog'
export type { SdkConfig } from './http'
export { SdkError } from './http'
export type { RoutesClient } from './routes'
export { createMemoryTokenStore, type TokenStore } from './tokens'
