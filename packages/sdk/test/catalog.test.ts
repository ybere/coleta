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

  it('createLocality POSTs the collection and parses the created resource back', async () => {
    const fetchMock = mockFetch(201, {
      locality_id: V7,
      name: 'Vale',
      linked_producers: [],
    })
    vi.stubGlobal('fetch', fetchMock)
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('tok')
    const sdk = createSdk({ baseUrl: 'http://api', tokens })
    // The write answers with the resource, so no follow-up read is needed.
    const res = await sdk.catalog.createLocality({ id: V7, name: 'Vale' })
    expect(res.locality_id).toBe(V7)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://api/v1/catalog/localities')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body as string)).toMatchObject({ id: V7, name: 'Vale' })
  })

  it('the versioning sub-resources are PUTs on the id in the path', async () => {
    const fetchMock = mockFetch(200, {
      producer_id: V7,
      name: 'P',
      locality_id: V7B,
      locality_name: 'L',
      active: true,
    })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })

    await sdk.catalog.setProducerLocality(V7, { locality_id: V7B })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`http://api/v1/catalog/producers/${V7}/locality`)
    expect(init.method).toBe('PUT')
    // The producer is named ONCE, by the path — never again in the body.
    expect(JSON.parse(init.body as string)).toEqual({ locality_id: V7B })
  })

  it('patchProducer is a PATCH carrying only the changed attributes', async () => {
    const fetchMock = mockFetch(200, {
      producer_id: V7,
      name: 'Novo',
      locality_id: V7B,
      locality_name: 'L',
      active: true,
    })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })

    await sdk.catalog.patchProducer(V7, { name: 'Novo' })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`http://api/v1/catalog/producers/${V7}`)
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body as string)).toEqual({ name: 'Novo' })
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

  it('throws SdkError on non-2xx, exposing the problem code', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch(409, {
        type: '/errors/locality-has-active-producers',
        title: 'Locality has active producers',
        status: 409,
        code: 'locality has active producers',
      }),
    )
    const sdk = createSdk({ baseUrl: 'http://api' })
    const error = await sdk.catalog
      .setLocalityActive(V7, { active: false })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(SdkError)
    expect((error as SdkError).code).toBe('locality has active producers')
  })

  it('validates input before sending (invalid uuid rejected locally)', async () => {
    const fetchMock = mockFetch(201, {})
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
