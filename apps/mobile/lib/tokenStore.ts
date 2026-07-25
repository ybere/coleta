import { createMemoryTokenStore, type TokenStore } from '@coleta/sdk'
import * as Device from 'expo-device'
import * as SecureStore from 'expo-secure-store'

const SESSION_KEY = 'coleta.session'
const COMPANY_KEY = 'coleta.company'

/**
 * The app keeps the refresh token in the Keychain (iOS) / Keystore (Android), NOT in a cookie.
 *
 * httpOnly defends against XSS, which is a browser problem — there is none here. What the app needs is
 * storage the operating system protects on a lost or rooted device, and one it can READ: the offline
 * slice will have to answer "do I still have a session?" without a network round trip, which an opaque
 * cookie jar cannot do. See ADR-0005.
 *
 * The chosen company persists NEXT TO the session, because the pair is what a cold start needs:
 * `POST /v1/auth/access-tokens` requires a company (no implicit emission), so a session without one cannot mint
 * anything. The access token itself stays in RAM, exactly as on the web.
 */
export function createSecureTokenStore(): TokenStore {
  const memory = createMemoryTokenStore()

  // Fire-and-forget with the rejection SWALLOWED — `void promise` alone does not absorb one, and a
  // broken keystore must cost only "sign in again after a restart", never a crash. The in-memory copy
  // still carries the running session.
  const persist = (key: string, value: string | undefined) => {
    const write = value ? SecureStore.setItemAsync(key, value) : SecureStore.deleteItemAsync(key)
    write.catch(() => {})
  }

  return {
    ...memory,
    setSessionToken(token) {
      memory.setSessionToken(token)
      persist(SESSION_KEY, token)
    },
    setCompanyId(companyId) {
      memory.setCompanyId(companyId)
      persist(COMPANY_KEY, companyId)
    },
  }
}

/**
 * Called once at boot. Returns whether a session was there — the session GATE decides what to render,
 * so the result must be observable, not fire-and-forget.
 */
export async function restoreSession(store: TokenStore): Promise<boolean> {
  try {
    const [token, companyId] = await Promise.all([
      SecureStore.getItemAsync(SESSION_KEY),
      SecureStore.getItemAsync(COMPANY_KEY),
    ])
    if (!token) return false
    store.setSessionToken(token)
    if (companyId) store.setCompanyId(companyId)
    return true
  } catch {
    // Unreadable keystore (passcode change, restore from backup): there is no session. Sign in again.
    return false
  }
}

/** The same shape the web fills from the Sec-CH-UA-* headers — built here from the device itself. */
export const clientHints = () => ({
  platform: Device.osName ?? undefined,
  platform_version: Device.osVersion ?? undefined,
  model: Device.modelName ?? undefined,
  brand: Device.brand ?? undefined,
  mobile: true,
})
