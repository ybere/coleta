import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { createHttp, type Http } from '../src/http'
import { createMemoryTokenStore } from '../src/tokens'

const ok = z.object({ ok: z.boolean() })
const BASE = 'http://localhost:3000'

// Typed with fetch's real signature so the assertions below can read the RequestInit we passed.
function stubFetch() {
  const fetch = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function lastCall(fetch: ReturnType<typeof stubFetch>) {
  const [input, init] = fetch.mock.calls[0] ?? []
  return { url: String(input), init: init ?? {} }
}

/** Header names are case-insensitive over the wire; our assertions should be too. */
function sentHeaders(fetch: ReturnType<typeof stubFetch>): Record<string, string> {
  const headers = (lastCall(fetch).init.headers ?? {}) as Record<string, string>
  return Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
}

/**
 * The verbs that carry a body, each exercised through the same shared request path. Only `post`
 * survives — put/patch/delete were removed: no client method ever used them and the API has no
 * such route.
 */
const BODY_METHODS = [{ name: 'post', verb: 'POST' }] as const

describe('http', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe.each(BODY_METHODS)('$name', ({ name, verb }) => {
    it(`issues a ${verb} to the base url with a JSON-encoded body`, async () => {
      const fetch = stubFetch()
      const http: Http = createHttp({ baseUrl: BASE })
      await http[name]('/x', { a: 1 }, ok)
      const { url, init } = lastCall(fetch)
      expect(url).toBe(`${BASE}/x`)
      expect(init.method).toBe(verb)
      expect(init.body).toBe(JSON.stringify({ a: 1 }))
    })

    it('parses the response through the schema', async () => {
      stubFetch()
      const http: Http = createHttp({ baseUrl: BASE })
      await expect(http[name]('/x', { a: 1 }, ok)).resolves.toEqual({ ok: true })
    })
  })

  it('issues a GET with the query string, and no body', async () => {
    const fetch = stubFetch()
    await createHttp({ baseUrl: BASE }).get('/x', { page: 2, absent: undefined }, ok)
    const { url, init } = lastCall(fetch)
    expect(url).toBe(`${BASE}/x?page=2`)
    expect(init.method).toBe('GET')
    expect(init.body).toBeUndefined()
  })

  /**
   * The content-type header is a claim about the payload, so it is sent exactly when there IS one.
   * Announcing application/json over an empty body makes Fastify refuse the request with
   * 400 FST_ERR_CTP_EMPTY_JSON_BODY at the parser, before any handler or guard runs — which broke
   * logout, every delete, and every completion endpoint.
   *
   * These cases stub `fetch`, so they pin the IMPLEMENTATION (which headers we build) and can never
   * observe what a server does with them. The behaviour is covered end to end, over a real socket,
   * by apps/api/test/sdk-transport.test.ts.
   */
  describe('content-type', () => {
    const contentTypeOf = async (call: (http: Http) => Promise<unknown>) => {
      const fetch = stubFetch()
      await call(createHttp({ baseUrl: BASE }))
      return sentHeaders(fetch)['content-type']
    }

    it('is sent when a body goes with it', async () => {
      for (const { name } of BODY_METHODS) {
        expect(await contentTypeOf((http) => http[name]('/x', { a: 1 }, ok))).toBe(
          'application/json',
        )
        vi.unstubAllGlobals()
      }
      expect(await contentTypeOf((http) => http.postVoid('/x', { a: 1 }))).toBe('application/json')
    })

    it('is omitted when there is no body', async () => {
      expect(await contentTypeOf((http) => http.get('/x', undefined, ok))).toBeUndefined()
      vi.unstubAllGlobals()
      expect(await contentTypeOf((http) => http.postVoid('/x'))).toBeUndefined()
      vi.unstubAllGlobals()
      expect(await contentTypeOf((http) => http.del('/x'))).toBeUndefined()
      vi.unstubAllGlobals()
      // The larger half of the bug: `write()` stringifies undefined to undefined, so this POST is
      // just as bodiless as a `del` — completion endpoints and collection finalize/reopen all land here.
      expect(await contentTypeOf((http) => http.post('/x', undefined, ok))).toBeUndefined()
    })
  })
})

const schema = z.object({ ok: z.boolean() })
const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('credentials', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('sends cookies — the web authenticates with an httpOnly session cookie', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ok: true }))
    const http = createHttp({ baseUrl: 'http://api.test', tokens: createMemoryTokenStore() })

    await http.get('/v1/thing', undefined, schema)

    expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({ credentials: 'include' })
  })

  it('declares the client type so the API knows where to put the refresh token', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ok: true }))
    const http = createHttp({
      baseUrl: 'http://api.test',
      tokens: createMemoryTokenStore(),
      clientType: 'native',
    })

    await http.get('/v1/thing', undefined, schema)

    const headers = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>
    expect(headers['x-client-type']).toBe('native')
  })
})

describe('transparent refresh', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('refreshes on a 401 and retries the request exactly once', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'fresh',
          expires_in: 900,
          company_id: '01890a5d-ac96-774b-bcce-b302099a8001',
          roles: ['admin'],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true }))

    const http = createHttp({ baseUrl: 'http://api.test', tokens })
    const result = await http.get('/v1/catalog/localities', undefined, schema)

    expect(result).toEqual({ ok: true })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
    expect(fetchSpy.mock.calls[1]?.[0]).toContain('/v1/auth/access-tokens')
    expect(tokens.getAccessToken()).toBe('fresh')

    const retryHeaders = fetchSpy.mock.calls[2]?.[1]?.headers as Record<string, string>
    expect(retryHeaders.authorization).toBe('Bearer fresh')
  })

  it('gives up when the refresh itself fails — the session is dead', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ message: 'no session' }, 401))

    const http = createHttp({ baseUrl: 'http://api.test', tokens })

    await expect(http.get('/v1/catalog/localities', undefined, schema)).rejects.toMatchObject({
      status: 401,
    })
    expect(tokens.getAccessToken()).toBeUndefined()
  })

  it('does not try to refresh when there is no company to refresh into', async () => {
    const tokens = createMemoryTokenStore()
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ message: 'unauthenticated' }, 401))

    const http = createHttp({ baseUrl: 'http://api.test', tokens })

    await expect(http.get('/v1/catalog/localities', undefined, schema)).rejects.toMatchObject({
      status: 401,
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('never refreshes a 401 that came FROM the refresh endpoint — that would recurse', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ message: 'no session' }, 401))

    const http = createHttp({ baseUrl: 'http://api.test', tokens })

    await expect(http.post('/v1/auth/access-tokens', {}, schema)).rejects.toMatchObject({
      status: 401,
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('authenticates the refresh with the SESSION token — never the expired access token', async () => {
    // On native there is no cookie: if the refresh carried the (expired) access token, requireSession
    // would hash a JWT, find no session row, and the user would be bounced once every 15 minutes.
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setSessionToken('opaque-session')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'fresh',
          expires_in: 900,
          company_id: '01890a5d-ac96-774b-bcce-b302099a8001',
          roles: ['admin'],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true }))

    const http = createHttp({ baseUrl: 'http://api.test', tokens, clientType: 'native' })
    await http.get('/v1/catalog/localities', undefined, schema)

    const refreshHeaders = fetchSpy.mock.calls[1]?.[1]?.headers as Record<string, string>
    expect(refreshHeaders.authorization).toBe('Bearer opaque-session')
  })

  it('coalesces concurrent refreshes — many 401s, ONE issue-access-token call', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    let refreshCalls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).includes('/v1/auth/access-tokens')) {
        refreshCalls++
        return jsonResponse({
          access_token: 'fresh',
          expires_in: 900,
          company_id: '01890a5d-ac96-774b-bcce-b302099a8001',
          roles: ['admin'],
        })
      }
      const headers = init?.headers as Record<string, string>
      return headers.authorization === 'Bearer fresh'
        ? jsonResponse({ ok: true })
        : jsonResponse({ message: 'expired' }, 401)
    })

    const http = createHttp({ baseUrl: 'http://api.test', tokens })
    await Promise.all([
      http.get('/v1/catalog/localities', undefined, schema),
      http.get('/v1/catalog/producers', undefined, schema),
      http.get('/v1/access/members', undefined, schema),
    ])

    expect(refreshCalls).toBe(1)
  })

  it('discards a refresh that raced a company switch — a stale token must not cross tenants', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/v1/auth/access-tokens')) {
        // The user switched company while this refresh was in flight.
        tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8002')
        return jsonResponse({
          access_token: 'token-for-the-OLD-company',
          expires_in: 900,
          company_id: '01890a5d-ac96-774b-bcce-b302099a8001',
          roles: ['admin'],
        })
      }
      return jsonResponse({ message: 'expired' }, 401)
    })

    const http = createHttp({ baseUrl: 'http://api.test', tokens })
    await expect(http.get('/v1/catalog/localities', undefined, schema)).rejects.toMatchObject({
      status: 401,
    })
    // Accepting it would silently render company A's data inside company B's UI.
    expect(tokens.getAccessToken()).not.toBe('token-for-the-OLD-company')
  })

  it('signals session death exactly when the refresh itself is refused', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')
    const onSessionDead = vi.fn()

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ message: 'no session' }, 401))

    const http = createHttp({ baseUrl: 'http://api.test', tokens, onSessionDead })
    await expect(http.get('/v1/catalog/localities', undefined, schema)).rejects.toMatchObject({
      status: 401,
    })

    expect(onSessionDead).toHaveBeenCalledTimes(1)
  })
})
