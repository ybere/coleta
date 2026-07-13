/**
 * Where the two credentials live. This is the ONLY thing that differs between the surfaces:
 *
 * - Admin Web: the access token sits in RAM and NOTHING is persisted. The refresh token is an httpOnly
 *   cookie the browser attaches by itself — which is exactly why `getSessionToken()` returns undefined
 *   there. JavaScript cannot read it, and that is the point (ADR-0005).
 * - App: the access token sits in RAM; the refresh token comes from expo-secure-store (Keychain /
 *   Keystore) and rides in the Authorization header.
 *
 * `companyId` is here because a refresh IS a company-scoped operation: to mint a new access token you
 * must say which company it is for. It is the last company the user chose.
 */
export interface TokenStore {
  getAccessToken(): string | undefined
  setAccessToken(token: string | undefined): void
  /** undefined on the web: the cookie is invisible to JavaScript, and the browser sends it for us. */
  getSessionToken(): string | undefined
  setSessionToken(token: string | undefined): void
  getCompanyId(): string | undefined
  setCompanyId(companyId: string | undefined): void
}

/** RAM only. The web uses this as-is; the app wraps it to persist the session token. */
export function createMemoryTokenStore(): TokenStore {
  let accessToken: string | undefined
  let sessionToken: string | undefined
  let companyId: string | undefined

  return {
    getAccessToken: () => accessToken,
    setAccessToken: (t) => {
      accessToken = t
    },
    getSessionToken: () => sessionToken,
    setSessionToken: (t) => {
      sessionToken = t
    },
    getCompanyId: () => companyId,
    setCompanyId: (id) => {
      companyId = id
    },
  }
}
