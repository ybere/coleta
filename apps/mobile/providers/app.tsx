import { createSdk, type Sdk } from '@coleta/sdk'
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react'
import type { AppConfig } from '../config'
import { uuidv7 } from '../lib/ids'
import { createSecureTokenStore, restoreSession } from '../lib/tokenStore'

/**
 * Injects the SDK client built from the config. The root layout parses the environment once and hands the
 * result to AppProviders; every screen below reaches the API through useSdk() and never touches
 * process.env (see CLAUDE.md).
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

export type SessionStatus = 'restoring' | 'signed-out' | 'signed-in'

export interface SessionState {
  status: SessionStatus
  markSignedIn: () => void
  markSignedOut: () => void
}

const SessionContext = createContext<SessionState | null>(null)

export function useSession(): SessionState {
  const session = useContext(SessionContext)
  if (!session)
    throw new Error('useSession must be used inside <AppProviders> or <SessionProvider>')
  return session
}

/** Test seam: inject any session state without SecureStore or a network. */
export function SessionProvider({ value, children }: { value: SessionState; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function AppProviders({ config, children }: { config: AppConfig; children: ReactNode }) {
  const store = useMemo(() => createSecureTokenStore(), [])
  /**
   * The TokenStore is a closure — INVISIBLE to React. The gate re-renders because this status lives
   * in useState; reading store.getSessionToken() during render would never update, and the user
   * would confirm the OTP and stay stuck on the login forever.
   */
  const [status, setStatus] = useState<SessionStatus>('restoring')

  const sdk = useMemo(
    () =>
      createSdk({
        baseUrl: config.api.baseUrl,
        tokens: store,
        clientType: 'native',
        // A refused refresh = the 90-day session expired or was revoked. Wipe the persisted pair — the
        // setters piggyback the SecureStore delete, fire-and-forget — so the next cold start goes straight
        // to the login instead of a doomed restore→refresh round trip. Then back to the login.
        onSessionDead: () => {
          store.setSessionToken(undefined)
          store.setCompanyId(undefined)
          setStatus('signed-out')
        },
      }),
    [config.api.baseUrl, store],
  )

  useEffect(() => {
    let cancelled = false
    ;(async (): Promise<SessionStatus> => {
      // Cold start: restore the session + company pair, then mint the first access token HERE — a
      // dead session is discovered now, not as a failed query on the first screen.
      if (!(await restoreSession(store))) return 'signed-out'
      const companyId = store.getCompanyId()
      if (!companyId) return 'signed-out'
      const result = await sdk.auth.issueAccessToken({ id: uuidv7(), company_id: companyId })
      return 'access_token' in result ? 'signed-in' : 'signed-out'
    })()
      .catch((): SessionStatus => 'signed-out')
      .then((next) => {
        if (!cancelled) setStatus(next)
      })
    return () => {
      cancelled = true
    }
  }, [sdk, store])

  const session = useMemo<SessionState>(
    () => ({
      status,
      markSignedIn: () => setStatus('signed-in'),
      markSignedOut: () => setStatus('signed-out'),
    }),
    [status],
  )

  return (
    <SdkProvider sdk={sdk}>
      <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
    </SdkProvider>
  )
}
