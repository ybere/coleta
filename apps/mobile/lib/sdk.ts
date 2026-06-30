import { createSdk } from '@coleta/sdk'

// Single shared SDK instance. The base URL comes from the public Expo env var
// (exposed to the bundle) and falls back to the local API during development.
export const sdk = createSdk({
  baseUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000',
})
