import { createSdk } from '@coleta/sdk'
import { SdkProvider } from '@coleta/sdk/react'
import { type ReactNode, useMemo } from 'react'
import type { AppConfig } from '../config'

/**
 * Injects the SDK client built from the config. The top-level entry point parses the environment once and
 * hands the result to AppProviders; every component below reaches the API through useSdk() and never
 * touches import.meta.env (see CLAUDE.md). The context itself lives in @coleta/sdk/react — the one seam
 * both clients share — and is re-exported here so features keep importing from their own providers.
 */
export { SdkProvider, useSdk } from '@coleta/sdk/react'

// The SDK is built ONCE with a memory store. The access token never leaves RAM; the refresh token is a
// cookie the browser owns.
export function AppProviders({ config, children }: { config: AppConfig; children: ReactNode }) {
  const sdk = useMemo(
    () =>
      createSdk({
        baseUrl: config.api.baseUrl,
        clientType: 'web',
        // The http layer learns the session died (a refresh was refused) below the AuthProvider in the
        // tree; a DOM event carries the news up without a circular dependency.
        onSessionDead: () => window.dispatchEvent(new Event('coleta:session-dead')),
      }),
    [config.api.baseUrl],
  )
  return <SdkProvider sdk={sdk}>{children}</SdkProvider>
}
