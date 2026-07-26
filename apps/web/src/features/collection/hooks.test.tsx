import { UUID_V7_RE } from '@coleta/contracts'
import { waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '../../../test/render'
import { useAuth } from '../auth/AuthProvider'
import {
  useConflicts,
  useCorrectEntry,
  useFinalizeRun,
  useLooseEntries,
  useReopenRun,
  useResolveConflict,
  useResolveLooseEntry,
  useRun,
  useRuns,
  useSetDelivery,
} from './hooks'

const RUN = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const ENTRY = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const PRODUCER = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'

const collection = {
  runs: vi.fn(),
  run: vi.fn(),
  conflicts: vi.fn(),
  looseEntries: vi.fn(),
  finalize: vi.fn(),
  reopen: vi.fn(),
  setDelivery: vi.fn(),
  correctEntry: vi.fn(),
  resolveConflict: vi.fn(),
  resolveLooseEntry: vi.fn(),
}

beforeEach(() => {
  for (const fn of Object.values(collection)) fn.mockReset().mockResolvedValue({})
  collection.runs.mockResolvedValue({ items: [], next_cursor: null })
})

/** The marker the `runs` fake stamps on each answer — invisible to the contract type, so read it here. */
function revisionOf(data: unknown): number {
  return (data as { revision?: number } | undefined)?.revision ?? 0
}

/** Drive a command hook to completion and hand back the fake it called. */
async function command<TInput>(
  hook: () => { mutateAsync: (input: TInput) => Promise<unknown> },
  input: TInput,
) {
  const { result } = renderHookWithProviders(hook, { sdk: { collection } })
  await result.current.mutateAsync(input)
}

describe('collection read hooks', () => {
  it('reads one run by its id', async () => {
    renderHookWithProviders(() => useRun(RUN), { sdk: { collection } })
    await waitFor(() => expect(collection.run).toHaveBeenCalledWith(RUN))
  })

  it('does not ask for a run before there is an id to ask about', async () => {
    // The sibling query is the clock: once IT has fired, a run request would have fired too.
    renderHookWithProviders(
      () => {
        useRun('')
        useRuns({ date: '2026-07-24' })
      },
      { sdk: { collection } },
    )
    await waitFor(() => expect(collection.runs).toHaveBeenCalled())
    expect(collection.run).not.toHaveBeenCalled()
  })

  it('reads the conflict and the loose-entry queues', async () => {
    renderHookWithProviders(
      () => {
        useConflicts()
        useLooseEntries()
      },
      { sdk: { collection } },
    )
    await waitFor(() => expect(collection.conflicts).toHaveBeenCalled())
    await waitFor(() => expect(collection.looseEntries).toHaveBeenCalled())
  })
})

describe('collection command hooks', () => {
  it('finalizes and reopens a run by its id', async () => {
    await command(useFinalizeRun, RUN)
    expect(collection.finalize).toHaveBeenCalledWith(RUN)

    await command(useReopenRun, RUN)
    expect(collection.reopen).toHaveBeenCalledWith(RUN)
  })

  it('states the delivery as the run id plus the desired end state', async () => {
    await command(useSetDelivery, { runId: RUN, delivered: true })
    expect(collection.setDelivery).toHaveBeenCalledWith(RUN, { delivered: true })
  })

  /**
   * The id in the PATH is the entry being superseded; the `id` in the BODY is the correction event's own
   * uuidv7. Sending the entry id in the body would parse and then supersede nothing.
   */
  it('corrects an entry with a FRESH event id in the body, not the entry id', async () => {
    await command(useCorrectEntry, { entryId: ENTRY, liters: 0 })
    expect(collection.correctEntry).toHaveBeenCalledWith(
      ENTRY,
      expect.objectContaining({ liters: 0 }),
    )
    const [, body] = collection.correctEntry.mock.calls[0] as [string, { id: string }]
    expect(body.id).toMatch(UUID_V7_RE)
    expect(body.id).not.toBe(ENTRY)
  })

  it('resolves a conflict with EITHER the winning measurement OR the typed litres, never both', async () => {
    await command(useResolveConflict, {
      producerId: PRODUCER,
      date: '2026-07-24',
      sourceEntryId: ENTRY,
    })
    expect(collection.resolveConflict).toHaveBeenCalledWith(
      expect.objectContaining({
        producer_id: PRODUCER,
        collection_date: '2026-07-24',
        source_entry_id: ENTRY,
      }),
    )
    const [typed] = collection.resolveConflict.mock.calls[0] as [Record<string, unknown>]
    expect(typed).not.toHaveProperty('liters')
    expect(typed.id).toMatch(UUID_V7_RE)

    collection.resolveConflict.mockClear()
    await command(useResolveConflict, { producerId: PRODUCER, date: '2026-07-24', liters: 42 })
    const [dairy] = collection.resolveConflict.mock.calls[0] as [Record<string, unknown>]
    expect(dairy).toMatchObject({ producer_id: PRODUCER, liters: 42 })
    expect(dairy).not.toHaveProperty('source_entry_id')
  })

  it('links a loose entry to a producer, and discards it when there is none', async () => {
    await command(useResolveLooseEntry, { entryId: ENTRY, action: 'link', producerId: PRODUCER })
    expect(collection.resolveLooseEntry).toHaveBeenCalledWith(
      ENTRY,
      expect.objectContaining({ action: 'link', producer_id: PRODUCER }),
    )

    collection.resolveLooseEntry.mockClear()
    await command(useResolveLooseEntry, { entryId: ENTRY, action: 'discard' })
    expect(collection.resolveLooseEntry).toHaveBeenCalledWith(
      ENTRY,
      expect.objectContaining({ action: 'discard' }),
    )
    const [, body] = collection.resolveLooseEntry.mock.calls[0] as [string, Record<string, unknown>]
    expect(body).not.toHaveProperty('producer_id')
  })

  /**
   * `discard` appends a superseding zero — it destroys the attribution, it is not a no-op. So it may
   * only ever come from someone ASKING to discard. An empty producer id is an unfinished form (the
   * repo's selects use `value=""` for "nothing chosen"), and a link with nothing chosen is a link the
   * server must refuse, never a discard the client performed on the operator's behalf.
   */
  it('never turns a link with no producer chosen into a discard', async () => {
    await command(useResolveLooseEntry, { entryId: ENTRY, action: 'link', producerId: '' })
    const [, body] = collection.resolveLooseEntry.mock.calls[0] as [string, Record<string, unknown>]
    expect(body).toMatchObject({ action: 'link', producer_id: '' })
    expect(body.action).not.toBe('discard')
  })

  /**
   * The ledger is one projection seen from four angles: a command that changes a run can also empty a
   * conflict or the loose queue, so every one of them invalidates the whole `collection` branch.
   */
  it('invalidates the read models after a command, so the day list refetches', async () => {
    // A fresh answer on every call, so the assertion is "the list was re-read", not "a fake was called
    // n times" — the AuthProvider re-keys the query when the company lands, which makes counting racy.
    let revision = 0
    collection.runs.mockImplementation(async () => ({
      items: [],
      next_cursor: null,
      revision: ++revision,
    }))
    const { result } = renderHookWithProviders(
      () => ({
        auth: useAuth(),
        list: useRuns({ date: '2026-07-24' }),
        finalize: useFinalizeRun(),
      }),
      { sdk: { collection } },
    )
    // Settle the company first: until it lands, the query key still has to change once more.
    await waitFor(() => expect(result.current.auth.status).toBe('signed-in'))
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const before = revisionOf(result.current.list.data)

    await result.current.finalize.mutateAsync(RUN)
    await waitFor(() => expect(revisionOf(result.current.list.data)).toBeGreaterThan(before))
  })
})
