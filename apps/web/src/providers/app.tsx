import { createSdk, type Sdk } from '@coleta/sdk'
import { createContext, type ReactNode, useContext, useMemo } from 'react'
import type { AppConfig } from '../config'

/**
 * Injects the SDK client built from the config. The top-level entry point parses the environment once and
 * hands the result to AppProviders; every component below reaches the API through useSdk() and never
 * touches import.meta.env (see CLAUDE.md).
 */

const SdkContext = createContext<Sdk | null>(null)

export function useSdk(): Sdk {
  const sdk = useContext(SdkContext)
  if (!sdk) throw new Error('useSdk must be used inside <AppProviders> or <SdkProvider>')
  return sdk
}

/** Injects an SDK directly. The seam tests use to supply a fake client with no config and no network. */
export function SdkProvider({ sdk, children }: { sdk: Sdk; children: ReactNode }) {
  return <SdkContext.Provider value={sdk}>{children}</SdkContext.Provider>
}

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
