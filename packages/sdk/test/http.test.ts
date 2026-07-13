import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { createHttp, type Http } from '../src/http'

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

/** The verbs that carry a body, each exercised through the same shared request path. */
const BODY_METHODS = [
  { name: 'post', verb: 'POST' },
  { name: 'put', verb: 'PUT' },
  { name: 'patch', verb: 'PATCH' },
  { name: 'delete', verb: 'DELETE' },
] as const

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

  it('sends a JSON content-type on every method — the API speaks nothing else', async () => {
    for (const { name } of BODY_METHODS) {
      const fetch = stubFetch()
      await createHttp({ baseUrl: BASE })[name]('/x', { a: 1 }, ok)
      expect(sentHeaders(fetch)['content-type']).toBe('application/json')
      vi.unstubAllGlobals()
    }
    const fetch = stubFetch()
    await createHttp({ baseUrl: BASE }).get('/x', undefined, ok)
    expect(sentHeaders(fetch)['content-type']).toBe('application/json')
  })

  it('sends the bearer token when there is one, on reads as well as writes', async () => {
    const fetch = stubFetch()
    await createHttp({ baseUrl: BASE, token: 't' }).get('/x', undefined, ok)
    expect(sentHeaders(fetch).authorization).toBe('Bearer t')

    vi.unstubAllGlobals()
    const onWrite = stubFetch()
    await createHttp({ baseUrl: BASE, token: 't' }).patch('/x', { a: 1 }, ok)
    expect(sentHeaders(onWrite).authorization).toBe('Bearer t')
  })

  it('omits the authorization header entirely when there is no token', async () => {
    const fetch = stubFetch()
    await createHttp({ baseUrl: BASE }).post('/x', { a: 1 }, ok)
    expect(sentHeaders(fetch)).not.toHaveProperty('authorization')
  })

  it('never attaches cookies: the API authenticates with a bearer token and allows no credentials', async () => {
    const fetch = stubFetch()
    await createHttp({ baseUrl: BASE }).post('/x', { a: 1 }, ok)
    // `credentials: 'include'` would make the browser demand Access-Control-Allow-Credentials and
    // reject every response the API sends — the API deliberately does not set it.
    expect(lastCall(fetch).init.credentials).toBeUndefined()
  })
})
