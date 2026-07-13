import type { z } from 'zod'
import { createMemoryTokenStore, type TokenStore } from './tokens'

export interface SdkConfig {
  baseUrl: string
  tokens?: TokenStore
  /** 'web' gets the refresh token as an httpOnly cookie; 'native' gets it in the body. Defaults to web. */
  clientType?: 'web' | 'native'
  /**
   * Fired exactly when a refresh is REFUSED by the server (401 from issue-access-token): the session
   * is dead and no retry will fix it. The app uses this to fall back to the login screen — without it,
   * a session that dies mid-use leaves the UI "signed in" over queries that all fail.
   */
  onSessionDead?: () => void
}

export class SdkError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`SDK request failed with status ${status}`)
    this.name = 'SdkError'
  }
}

type Write = <T>(path: string, body: unknown, responseSchema: z.ZodType<T>) => Promise<T>

export interface Http {
  get<T>(
    path: string,
    query: Record<string, unknown> | undefined,
    responseSchema: z.ZodType<T>,
  ): Promise<T>
  post: Write
  tokens: TokenStore
}

const REFRESH_PATH = '/v1/auth/issue-access-token'

/** A UUIDv7 for the refresh command's idempotency key. Good enough without pulling in a dependency. */
const uuidV7 = (): string => {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const ts = BigInt(Date.now())
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function createHttp(config: SdkConfig): Http {
  const tokens = config.tokens ?? createMemoryTokenStore()
  const clientType = config.clientType ?? 'web'

  /**
   * The credential is selected BY PATH, mirroring the server's two guards: routes under /v1/auth are
   * session-authenticated; everything else wants the access token. `access ?? session` would be a bug —
   * an EXPIRED access token in the store would outrank the perfectly valid session on native, and the
   * refresh itself would 401 forever.
   */
  const headers = (path: string): Record<string, string> => {
    const bearer = path.startsWith('/v1/auth')
      ? tokens.getSessionToken() // undefined on the web — the httpOnly cookie rides along instead
      : tokens.getAccessToken()
    return {
      'content-type': 'application/json',
      'x-client-type': clientType,
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    }
  }

  const toQueryString = (query: Record<string, unknown> | undefined): string => {
    if (!query) return ''
    const entries = Object.entries(query).filter(([, v]) => v !== undefined)
    if (entries.length === 0) return ''
    const sp = new URLSearchParams()
    for (const [k, v] of entries) sp.set(k, String(v))
    return `?${sp.toString()}`
  }

  /**
   * Mint a new access token from the session. Returns false when there is nothing to refresh INTO or the
   * session itself is dead — in which case the caller lets the original 401 through and the app sends the
   * user back to the login screen.
   */
  async function doRefresh(): Promise<boolean> {
    const companyId = tokens.getCompanyId()
    if (!companyId) return false

    const res = await fetch(`${config.baseUrl}${REFRESH_PATH}`, {
      method: 'POST',
      headers: headers(REFRESH_PATH), // the SESSION credential — see headers()
      credentials: 'include',
      body: JSON.stringify({ id: uuidV7(), company_id: companyId }),
    })
    if (res.status === 401) {
      // The server refused the SESSION itself. No retry will fix this; the app must re-login.
      tokens.setAccessToken(undefined)
      config.onSessionDead?.()
      return false
    }
    if (!res.ok) {
      tokens.setAccessToken(undefined)
      return false
    }
    const body = (await res.json()) as { access_token?: string }
    if (!body.access_token) {
      tokens.setAccessToken(undefined)
      return false
    }
    // The user may have switched company while this refresh was in flight. A token minted for the OLD
    // company must be discarded, or every subsequent query would silently render another tenant's data
    // under the new company's UI.
    if (tokens.getCompanyId() !== companyId) return false
    tokens.setAccessToken(body.access_token)
    return true
  }

  /**
   * Single-flight: N concurrent 401s (a page full of queries expiring together) must produce ONE
   * issue-access-token call that everyone awaits, not N parallel mints.
   */
  let refreshInFlight: Promise<boolean> | null = null
  function refresh(): Promise<boolean> {
    refreshInFlight ??= doRefresh().finally(() => {
      refreshInFlight = null
    })
    return refreshInFlight
  }

  /**
   * ONE request path. On a 401 it refreshes once and replays — the access token is short-lived by design,
   * so an expiry mid-session is the normal case, not an error the user should ever see.
   *
   * The refresh endpoint is excluded, or a dead session would recurse forever.
   */
  async function send(path: string, init: RequestInit, retry = true): Promise<Response> {
    const res = await fetch(`${config.baseUrl}${path}`, {
      ...init,
      headers: headers(path),
      credentials: 'include',
    })
    if (res.status === 401 && retry && path !== REFRESH_PATH && (await refresh())) {
      return send(path, init, false)
    }
    return res
  }

  async function parse<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
    const json = await res.json().catch(() => null)
    if (!res.ok) throw new SdkError(res.status, json)
    return schema.parse(json)
  }

  return {
    tokens,
    async get(path, query, responseSchema) {
      const res = await send(`${path}${toQueryString(query)}`, { method: 'GET' })
      return parse(res, responseSchema)
    },
    async post(path, body, responseSchema) {
      const res = await send(path, { method: 'POST', body: JSON.stringify(body) })
      return parse(res, responseSchema)
    },
  }
}
