import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSdk } from '../src'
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

describe('sdk routes', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('create POSTs the parsed body to /v1/routes/create and parses commandResult', async () => {
    const fetchMock = mockFetch(200, { status: 'accepted', id: V7 })
    vi.stubGlobal('fetch', fetchMock)
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('tok')
    const sdk = createSdk({ baseUrl: 'http://api', tokens })
    const res = await sdk.routes.create({
      id: V7,
      name: 'Rota 1',
      weekday: 'monday',
      driver_id: V7B,
      locality_ids: [V7],
      quality: { tests: [] },
    })
    expect(res.status).toBe('accepted')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://api/v1/routes/create')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body as string)).toMatchObject({ name: 'Rota 1', weekday: 'monday' })
  })

  it('validates input before sending (invalid weekday rejected locally)', async () => {
    const fetchMock = mockFetch(200, { status: 'accepted', id: V7 })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })
    await expect(
      sdk.routes.create({
        id: V7,
        name: 'Rota 1',
        weekday: 'sunday',
        driver_id: V7B,
        locality_ids: [V7],
        quality: { tests: [] },
      } as never),
    ).rejects.toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('list GETs /v1/routes/list passing { weekday, cursor } through', async () => {
    const fetchMock = mockFetch(200, { items: [], next_cursor: null, active_total: 0 })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })
    const res = await sdk.routes.list({ weekday: 'monday', cursor: 'c1' })
    expect(res.active_total).toBe(0)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/v1/routes/list?')
    expect(url).toContain('weekday=monday')
    expect(url).toContain('cursor=c1')
    expect(init.method).toBe('GET')
  })

  it('roster requires the YYYY-MM-DD date shape locally', async () => {
    const fetchMock = mockFetch(200, { producers: [] })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })
    await expect(sdk.routes.roster({ route_id: V7, date: '15-07-2026' })).rejects.toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('describe forwards an explicit substitute_driver_id: null', async () => {
    const fetchMock = mockFetch(200, { status: 'accepted', id: V7 })
    vi.stubGlobal('fetch', fetchMock)
    const sdk = createSdk({ baseUrl: 'http://api' })
    await sdk.routes.describe({ id: V7, substitute_driver_id: null })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://api/v1/routes/describe')
    expect(JSON.parse(init.body as string)).toMatchObject({ substitute_driver_id: null })
  })
})
