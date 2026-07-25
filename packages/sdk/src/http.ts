import { type Problem, problem as problemSchema } from '@coleta/contracts'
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

/**
 * Every non-2xx answer, thrown. `problem` is present whenever the API shaped the failure as RFC 9457
 * — which is always, now — and `problem.code` is the stable string a UI switches on. It is typed but
 * still optional, because a proxy or a load balancer can return a 502 that never reached the API.
 */
export class SdkError extends Error {
  readonly problem?: Problem

  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`SDK request failed with status ${status}`)
    this.name = 'SdkError'
    const parsed = problemSchema.safeParse(body)
    if (parsed.success) this.problem = parsed.data
  }

  /** The machine-readable code, or undefined when the failure never reached the API. */
  get code(): string | undefined {
    return this.problem?.code
  }
}

export type Write = <T>(path: string, body: unknown, responseSchema: z.ZodType<T>) => Promise<T>

export interface Http {
  get<T>(
    path: string,
    query: Record<string, unknown> | undefined,
    responseSchema: z.ZodType<T>,
  ): Promise<T>
  post: Write
  patch: Write
  put: Write
  /** For the 202/204 answers that carry no representation: request the OTP, resend an invite, log out. */
  postVoid(path: string, body?: unknown): Promise<void>
  del(path: string, query?: Record<string, unknown>): Promise<void>
  /**
   * Uploads raw bytes to an ABSOLUTE presigned URL (S3/MinIO) — the one request that bypasses everything
   * `send()` does: no `baseUrl`, no `authorization` header, no cookies, no JSON body, no 401-refresh. The
   * storage signature IS the authorization, and attaching ours would break the signed request. The
   * `contentType` must match what the presign was minted for, or the store rejects the PUT.
   */
  putBytes(url: string, body: Blob | ArrayBuffer, contentType: string): Promise<void>
  tokens: TokenStore
}

const REFRESH_PATH = '/v1/auth/access-tokens'

export function createHttp(config: SdkConfig): Http {
  const tokens = config.tokens ?? createMemoryTokenStore()
  const clientType = config.clientType ?? 'web'

  /**
   * The credential is selected BY PATH, mirroring the server's two guards: routes under /v1/auth are
   * session-authenticated; everything else wants the access token. `access ?? session` would be a bug —
   * an EXPIRED access token in the store would outrank the perfectly valid session on native, and the
   * refresh itself would 401 forever.
   */
  const headers = (path: string, hasBody: boolean): Record<string, string> => {
    const bearer = path.startsWith('/v1/auth')
      ? tokens.getSessionToken() // undefined on the web — the httpOnly cookie rides along instead
      : tokens.getAccessToken()
    return {
      /**
       * ONLY when a body is actually being sent. The header is a claim about the payload, and Fastify
       * enforces it: a request that announces application/json and carries nothing is refused with
       * 400 FST_ERR_CTP_EMPTY_JSON_BODY by the content-type parser, BEFORE any handler or guard runs.
       * That is every `del`, every `postVoid` without a body, and every `post(path, undefined, …)` —
       * the logout among them. Sending `{}` from the call sites would not be the same fix: an empty
       * object is a body, and a route whose schema forbids one would then reject it.
       */
      ...(hasBody ? { 'content-type': 'application/json' } : {}),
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
      headers: headers(REFRESH_PATH, true), // the SESSION credential — see headers()
      credentials: 'include',
      body: JSON.stringify({ company_id: companyId }),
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
      // `init.body` is the single source of truth for whether a content-type may be claimed. Deriving it
      // here rather than at each verb keeps `get`, `del` and a bodiless `postVoid` correct for free —
      // note `write()` passes JSON.stringify(undefined), which IS undefined, so those land here too.
      headers: headers(path, init.body !== undefined),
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

  /** A 202/204 answer has no body to read — only a failure to raise. */
  async function expectNoContent(res: Response): Promise<void> {
    if (res.ok) return
    throw new SdkError(res.status, await res.json().catch(() => null))
  }

  /** POST/PATCH/PUT differ only in the method: one JSON body in, one representation out. */
  const write =
    (method: 'POST' | 'PATCH' | 'PUT'): Write =>
    async (path, body, responseSchema) =>
      parse(await send(path, { method, body: JSON.stringify(body) }), responseSchema)

  return {
    tokens,
    async get(path, query, responseSchema) {
      const res = await send(`${path}${toQueryString(query)}`, { method: 'GET' })
      return parse(res, responseSchema)
    },
    post: write('POST'),
    patch: write('PATCH'),
    put: write('PUT'),
    async postVoid(path, body) {
      const init: RequestInit = { method: 'POST' }
      if (body !== undefined) init.body = JSON.stringify(body)
      return expectNoContent(await send(path, init))
    },
    async del(path, query) {
      return expectNoContent(await send(`${path}${toQueryString(query)}`, { method: 'DELETE' }))
    },
    async putBytes(url, body, contentType) {
      // Direct fetch, NOT send(): an absolute URL, the caller's Content-Type, and none of our headers,
      // baseUrl, credentials or refresh — the presigned signature is the only authorization.
      const res = await fetch(url, {
        method: 'PUT',
        headers: { 'content-type': contentType },
        body,
      })
      return expectNoContent(res)
    },
  }
}
