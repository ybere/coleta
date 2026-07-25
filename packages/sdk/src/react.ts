import { createContext, createElement, type ReactNode, useContext } from 'react'
import type { Sdk } from './index'

/**
 * The React binding both clients share. Each app's entry point parses its environment once, builds the
 * SDK from those values and injects it here; every component below reaches the API through useSdk() and
 * never touches the environment (see CLAUDE.md). Deliberately a separate `@coleta/sdk/react` subexport:
 * the root module stays free of a react dependency.
 */

const SdkContext = createContext<Sdk | null>(null)

export function useSdk(): Sdk {
  const sdk = useContext(SdkContext)
  if (!sdk) throw new Error('useSdk must be used inside <AppProviders> or <SdkProvider>')
  return sdk
}

/** Injects an SDK directly. The seam tests use to supply a fake client with no config and no network. */
export function SdkProvider({ sdk, children }: { sdk: Sdk; children: ReactNode }) {
  return createElement(SdkContext.Provider, { value: sdk }, children)
}
