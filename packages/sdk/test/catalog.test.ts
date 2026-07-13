import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSdk, SdkError } from '../src'
import { createMemoryTokenStore } from '../src/tokens'

const V7 = '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5a6b'
const V7B = '018f3e2a-7c3a-7b4e-89ab-2c2d3e4f5a6c'

function mockFetch(status: number, body: unknown) {
  return vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  )
}

describe('sdk catalog', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('createLocality POSTs to the right path with auth header and parses commandResult', async () => {
    const fetchMock = mockFetch(200, { status: 'accepted', id: V7 })
    vi.stubGlobal('fetch', fetchMock)
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('tok')
    const sdk = createSdk({ baseUrl: 'http://api', tokens })
    const res = await sdk.catalog.createLocality({ id: V7, name: 'Vale' })
    expect(res.status).toBe('accepted')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://api/v1/catalog/create-locality')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body as string)).toMatchObject({ id: V7, name: 'Vale' })
  })

  it('producers GETs with a query string and parses the paginated result', async () => {
    const fetchMock = mockFetch(200, { items: [], next_cursor: null, active_total: 0 })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })
    const res = await sdk.catalog.producers({ search: 'sit', active: true })
    expect(res.active_total).toBe(0)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/v1/catalog/producers?')
    expect(url).toContain('search=sit')
    expect(url).toContain('active=true')
    expect(init.method).toBe('GET')
  })

  it('throws SdkError on non-2xx', async () => {
    vi.stubGlobal('fetch', mockFetch(400, { error: 'bad' }))
    const sdk = createSdk({ baseUrl: 'http://api' })
    await expect(
      sdk.catalog.moveProducer({ id: V7, producer_id: V7B, to_locality_id: V7 }),
    ).rejects.toBeInstanceOf(SdkError)
  })

  it('validates input before sending (invalid uuid rejected locally)', async () => {
    const fetchMock = mockFetch(200, { status: 'accepted', id: V7 })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })
    await expect(
      sdk.catalog.createProducer({ id: 'nope', name: 'P', locality_id: V7 } as never),
    ).rejects.toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('validates list-query input before sending (invalid locality_id rejected locally)', async () => {
    const fetchMock = mockFetch(200, { items: [], next_cursor: null, active_total: 0 })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })
    await expect(sdk.catalog.producers({ locality_id: 'not-a-uuid' } as never)).rejects.toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
