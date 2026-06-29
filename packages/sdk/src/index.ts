import { createCatalogClient } from './catalog'
import { createHttp, type SdkConfig } from './http'

export function createSdk(config: SdkConfig) {
  const http = createHttp(config)
  return { catalog: createCatalogClient(http) }
}
export type Sdk = ReturnType<typeof createSdk>
export type { SdkConfig } from './http'
export { SdkError } from './http'
