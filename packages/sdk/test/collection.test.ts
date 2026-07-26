import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Sdk } from '../src'
import { createSdk } from '../src'

const RUN = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const PRODUCER = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
/** The event being ADDRESSED — it belongs in the PATH. */
const ENTRY = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'
/** The NEW event the admin is minting — it belongs in the BODY, and it is deliberately different. */
const NEW_EVENT = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a04'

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
const runs = { items: [], next_cursor: null }
const conflicts = { items: [], next_cursor: null, pending_total: 0 }
const looseEntries = { items: [], next_cursor: null, pending_total: 0, pending_liters: 0 }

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

/** The one request the call made, as the wire saw it: path, verb, and the decoded JSON body. */
function requestOf(fetchMock: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
  return {
    url,
    method: init.method,
    body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body,
  }
}

beforeEach(() => {
  vi.restoreAllMocks()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

/**
 * Every method of the collection client, pinned on the THREE axes a refactor can silently flip: the
 * PATH, the VERB and the BODY. None of them is checked by `tsc` — `http.put` and `http.post` have the
 * same signature, a path is a template string, and `correctEntry`/`resolveLooseEntry` take one uuid in
 * the path and a DIFFERENT one in the body, so swapping them compiles. The transport bug that reached
 * production (an `application/json` header over an empty body) was exactly this class of mistake, and
 * nothing enumerated the surface it lived on.
 */
const CASES: {
  name: string
  response: unknown
  invoke: (sdk: Sdk) => Promise<unknown>
  url: string
  method: string
  /** `undefined` means the request must carry NO body at all — see `finalize`/`reopen`. */
  body: unknown
}[] = [
  {
    name: 'startRun',
    response: detail,
    invoke: (sdk) =>
      sdk.collection.startRun({ id: RUN, route_id: PRODUCER, collection_date: '2026-07-24' }),
    url: 'https://api.test/v1/collection/runs',
    method: 'POST',
    body: { id: RUN, route_id: PRODUCER, collection_date: '2026-07-24' },
  },
  {
    name: 'recordEntry',
    response: detail,
    invoke: (sdk) =>
      sdk.collection.recordEntry(RUN, { id: NEW_EVENT, producer_id: PRODUCER, liters: 12 }),
    url: `https://api.test/v1/collection/runs/${RUN}/entries`,
    method: 'POST',
    body: { id: NEW_EVENT, producer_id: PRODUCER, liters: 12 },
  },
  {
    name: 'recordLooseEntry',
    response: detail,
    invoke: (sdk) =>
      sdk.collection.recordLooseEntry(RUN, { id: NEW_EVENT, liters: 40, note: 'perto do Ipe' }),
    url: `https://api.test/v1/collection/runs/${RUN}/loose-entries`,
    method: 'POST',
    body: { id: NEW_EVENT, liters: 40, note: 'perto do Ipe' },
  },
  {
    name: 'finalize',
    response: detail,
    invoke: (sdk) => sdk.collection.finalize(RUN),
    url: `https://api.test/v1/collection/runs/${RUN}/finalization`,
    method: 'POST',
    body: undefined,
  },
  {
    name: 'reopen',
    response: detail,
    invoke: (sdk) => sdk.collection.reopen(RUN),
    url: `https://api.test/v1/collection/runs/${RUN}/reopening`,
    method: 'POST',
    body: undefined,
  },
  {
    // The client's ONLY PUT. Swapping it to `post` compiles and every delivery confirmation 404s.
    name: 'setDelivery',
    response: detail,
    invoke: (sdk) => sdk.collection.setDelivery(RUN, { delivered: true }),
    url: `https://api.test/v1/collection/runs/${RUN}/delivery`,
    method: 'PUT',
    body: { delivered: true },
  },
  {
    // PATH = the entry being superseded; BODY `id` = the correction's own uuidv7. Not interchangeable.
    name: 'correctEntry',
    response: detail,
    invoke: (sdk) => sdk.collection.correctEntry(ENTRY, { id: NEW_EVENT, liters: 90 }),
    url: `https://api.test/v1/collection/entries/${ENTRY}/corrections`,
    method: 'POST',
    body: { id: NEW_EVENT, liters: 90 },
  },
  {
    name: 'resolveConflict',
    response: conflicts,
    invoke: (sdk) =>
      sdk.collection.resolveConflict({
        id: NEW_EVENT,
        producer_id: PRODUCER,
        collection_date: '2026-07-24',
        source_entry_id: ENTRY,
      }),
    url: 'https://api.test/v1/collection/resolutions',
    method: 'POST',
    body: {
      id: NEW_EVENT,
      producer_id: PRODUCER,
      collection_date: '2026-07-24',
      source_entry_id: ENTRY,
    },
  },
  {
    // Same two-uuid hazard as `correctEntry`: the loose collection in the path, the decision in the body.
    name: 'resolveLooseEntry',
    response: looseEntries,
    invoke: (sdk) =>
      sdk.collection.resolveLooseEntry(ENTRY, {
        id: NEW_EVENT,
        action: 'link',
        producer_id: PRODUCER,
      }),
    url: `https://api.test/v1/collection/loose-entries/${ENTRY}/resolution`,
    method: 'POST',
    body: { id: NEW_EVENT, action: 'link', producer_id: PRODUCER },
  },
  {
    name: 'runs',
    response: runs,
    invoke: (sdk) => sdk.collection.runs({ date: '2026-07-24', status: 'finalized' }),
    url: 'https://api.test/v1/collection/runs?date=2026-07-24&status=finalized',
    method: 'GET',
    body: undefined,
  },
  {
    name: 'run',
    response: detail,
    invoke: (sdk) => sdk.collection.run(RUN),
    url: `https://api.test/v1/collection/runs/${RUN}`,
    method: 'GET',
    body: undefined,
  },
  {
    name: 'conflicts',
    response: conflicts,
    invoke: (sdk) => sdk.collection.conflicts({ limit: 5 }),
    url: 'https://api.test/v1/collection/conflicts?limit=5',
    method: 'GET',
    body: undefined,
  },
  {
    name: 'looseEntries',
    response: looseEntries,
    invoke: (sdk) => sdk.collection.looseEntries({ cursor: '2026-07-24|x' }),
    url: 'https://api.test/v1/collection/loose-entries?cursor=2026-07-24%7Cx',
    method: 'GET',
    body: undefined,
  },
]

describe('collection client — path, verb and body', () => {
  it.each(CASES)('$name', async ({ response, invoke, url, method, body }) => {
    const { sdk, fetchMock } = sdkWith(response)
    await invoke(sdk)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(requestOf(fetchMock)).toEqual({ url, method, body })
  })

  it('covers every method the collection client exposes', () => {
    const { sdk } = sdkWith(detail)
    expect(CASES.map((testCase) => testCase.name).sort()).toEqual(
      Object.keys(sdk.collection).sort(),
    )
  })
})

describe('collection client — responses and local validation', () => {
  it('returns the run detail a write answers with', async () => {
    const { sdk } = sdkWith(detail)
    const result = await sdk.collection.startRun({
      id: RUN,
      route_id: PRODUCER,
      collection_date: '2026-07-24',
    })
    expect(result.run_id).toBe(RUN)
  })

  it('a resolution answers the refreshed queue', async () => {
    const { sdk } = sdkWith(conflicts)
    const queue = await sdk.collection.resolveConflict({
      id: NEW_EVENT,
      producer_id: PRODUCER,
      collection_date: '2026-07-24',
      liters: 240,
    })
    expect(queue.pending_total).toBe(0)
  })

  it('validates the input locally — a bad payload never leaves the client', async () => {
    const { sdk, fetchMock } = sdkWith(detail)
    await expect(
      sdk.collection.recordLooseEntry(RUN, { id: ENTRY, liters: 0 }),
    ).rejects.toBeInstanceOf(Error)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a resolution that names both a source and a value (F9)', async () => {
    const { sdk, fetchMock } = sdkWith(conflicts)
    await expect(
      sdk.collection.resolveConflict({
        id: NEW_EVENT,
        producer_id: PRODUCER,
        collection_date: '2026-07-24',
        source_entry_id: ENTRY,
        liters: 240,
      }),
    ).rejects.toBeInstanceOf(Error)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
