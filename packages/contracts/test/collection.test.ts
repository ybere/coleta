import { describe, expect, it } from 'vitest'
import {
  PROBLEM_STATUS,
  problemCode,
  recordEntry,
  recordLooseEntry,
  resolveConflict,
  resolveLooseEntry,
  runDetailResult,
  startRun,
} from '../src'

const ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const OTHER = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'

describe('collection commands', () => {
  it('startRun requires a uuidv7 id, a route and a calendar day', () => {
    expect(startRun.parse({ id: ID, route_id: OTHER, collection_date: '2026-07-24' })).toEqual({
      id: ID,
      route_id: OTHER,
      collection_date: '2026-07-24',
    })
    expect(
      startRun.safeParse({ id: ID, route_id: OTHER, collection_date: '24/07/2026' }).success,
    ).toBe(false)
  })

  it('a producer record accepts 0 litres but never a fraction or a negative', () => {
    expect(recordEntry.safeParse({ id: ID, producer_id: OTHER, liters: 0 }).success).toBe(true)
    expect(recordEntry.safeParse({ id: ID, producer_id: OTHER, liters: 12.5 }).success).toBe(false)
    expect(recordEntry.safeParse({ id: ID, producer_id: OTHER, liters: -1 }).success).toBe(false)
  })

  it('a loose collection demands more than zero — a zero has nothing to review (C6)', () => {
    expect(recordLooseEntry.safeParse({ id: ID, liters: 0 }).success).toBe(false)
    expect(recordLooseEntry.safeParse({ id: ID, liters: 120, note: 'Sitio do Joao' }).success).toBe(
      true,
    )
  })

  it('a conflict resolution carries EXACTLY one of source_entry_id or liters (F9)', () => {
    const base = { id: ID, producer_id: OTHER, collection_date: '2026-07-24' }
    expect(resolveConflict.safeParse({ ...base, source_entry_id: OTHER }).success).toBe(true)
    expect(resolveConflict.safeParse({ ...base, liters: 310 }).success).toBe(true)
    expect(resolveConflict.safeParse(base).success).toBe(false)
    expect(
      resolveConflict.safeParse({ ...base, source_entry_id: OTHER, liters: 310 }).success,
    ).toBe(false)
  })

  it('a loose decision is link-with-producer or discard, never link without one (F10)', () => {
    expect(resolveLooseEntry.safeParse({ id: ID, action: 'discard' }).success).toBe(true)
    expect(resolveLooseEntry.safeParse({ id: ID, action: 'link' }).success).toBe(false)
    expect(
      resolveLooseEntry.safeParse({ id: ID, action: 'link', producer_id: OTHER }).success,
    ).toBe(true)
  })
})

describe('collection responses', () => {
  it('runDetailResult ENCODES what it parses — no transform may sit in a response schema', () => {
    const detail = {
      run_id: ID,
      collection_date: '2026-07-24',
      status: 'in_progress' as const,
      reopened: false,
      finalized_at: null,
      delivery: 'pending' as const,
      route: { id: OTHER, name: 'Rota Sul' },
      driver: { id: OTHER, name: 'Antonio' },
      total_liters: 120,
      recorded_count: 1,
      pending_count: 1,
      localities: [
        {
          locality_id: OTHER,
          locality_name: 'Pe de Serra',
          subtotal_liters: 120,
          visited: true,
          producers: [
            { producer_id: OTHER, name: 'Jose', liters: 120, entry_id: ID, replaced: false },
            { producer_id: ID, name: 'Maria', liters: null, entry_id: null, replaced: false },
          ],
        },
      ],
      loose_entries: [],
    }
    expect(runDetailResult.parse(detail)).toEqual(detail)
    expect(runDetailResult.safeEncode(detail).success).toBe(true)
  })
})

describe('problem codes', () => {
  it('every new collection code has a status', () => {
    for (const code of [
      'run not found',
      'entry not found',
      'producer not in run snapshot',
      'entry already superseded',
      'entry is not a loose collection',
      'entry is not a producer collection',
      'no conflict for this producer and date',
      'source entry is not part of this conflict',
    ] as const) {
      expect(problemCode.safeParse(code).success).toBe(true)
      expect(PROBLEM_STATUS[code]).toBeGreaterThanOrEqual(400)
    }
  })
})
