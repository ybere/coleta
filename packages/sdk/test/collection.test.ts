import { describe, expect, it, vi } from 'vitest'
import { createSdk } from '../src'

const RUN = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const PRODUCER = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const ENTRY = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'

const detail = {
  run_id: RUN,
  collection_date: '2026-07-24',
  status: 'in_progress',
  reopened: false,
  finalized_at: null,
  delivery: 'pending',
  route: { id: PRODUCER, name: 'Rota Sul' },
  driver: { id: PRODUCER, name: 'Antonio' },
  total_liters: 0,
  recorded_count: 0,
  pending_count: 0,
  localities: [],
  loose_entries: [],
}

function sdkWith(body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return { sdk: createSdk({ baseUrl: 'https://api.test', clientType: 'web' }), fetchMock }
}

describe('collection client', () => {
  it('posts a run to the plural collection and returns the run detail', async () => {
    const { sdk, fetchMock } = sdkWith(detail)
    const result = await sdk.collection.startRun({
      id: RUN,
      route_id: PRODUCER,
      collection_date: '2026-07-24',
    })
    expect(result.run_id).toBe(RUN)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.test/v1/collection/runs')
    expect(init.method).toBe('POST')
  })

  it('records an entry under the run it belongs to', async () => {
    const { sdk, fetchMock } = sdkWith(detail)
    await sdk.collection.recordEntry(RUN, { id: ENTRY, producer_id: PRODUCER, liters: 12 })
    const [url] = fetchMock.mock.calls[0] as unknown as [string]
    expect(url).toBe(`https://api.test/v1/collection/runs/${RUN}/entries`)
  })

  it('validates the input locally — a bad payload never leaves the client', async () => {
    const { sdk, fetchMock } = sdkWith(detail)
    await expect(
      sdk.collection.recordLooseEntry(RUN, { id: ENTRY, liters: 0 }),
    ).rejects.toBeInstanceOf(Error)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a resolution answers the refreshed queue', async () => {
    const { sdk, fetchMock } = sdkWith({ items: [], next_cursor: null, pending_total: 0 })
    const queue = await sdk.collection.resolveConflict({
      id: ENTRY,
      producer_id: PRODUCER,
      collection_date: '2026-07-24',
      liters: 240,
    })
    expect(queue.pending_total).toBe(0)
    const [url] = fetchMock.mock.calls[0] as unknown as [string]
    expect(url).toBe('https://api.test/v1/collection/resolutions')
  })
})
