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

export function AppProviders({ config, children }: { config: AppConfig; children: ReactNode }) {
  const sdk = useMemo(() => createSdk({ baseUrl: config.api.baseUrl }), [config.api.baseUrl])
  return <SdkProvider sdk={sdk}>{children}</SdkProvider>
}
