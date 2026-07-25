import { describe, expect, it } from 'vitest'
import {
  correctEntry,
  PROBLEM_STATUS,
  problemCode,
  recordEntry,
  recordLooseEntry,
  resolveConflict,
  resolveLooseEntry,
  runDetailResult,
  setRunDelivery,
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

  it('startRun refuses an id that is not a uuidv7', () => {
    const rest = { route_id: OTHER, collection_date: '2026-07-24' }
    expect(startRun.safeParse({ id: 'not-a-uuid', ...rest }).success).toBe(false)
    // A well-formed uuidv4 is still refused — the version nibble must be 7.
    expect(
      startRun.safeParse({ id: '9f3e2a1b-aaaa-4b4e-89ab-1c2d3e4f5a01', ...rest }).success,
    ).toBe(false)
  })

  it('collection_date must be a real calendar day, not merely the YYYY-MM-DD shape', () => {
    const base = { id: ID, route_id: OTHER }
    expect(startRun.safeParse({ ...base, collection_date: '2026-13-45' }).success).toBe(false)
    expect(startRun.safeParse({ ...base, collection_date: '2026-02-30' }).success).toBe(false)
    expect(startRun.safeParse({ ...base, collection_date: '2026-02-28' }).success).toBe(true)
  })

  it('occurred_at is a strict ISO timestamp — V8 fallback-parser dates are refused', () => {
    const base = { id: ID, producer_id: OTHER, liters: 10 }
    expect(recordEntry.safeParse({ ...base, occurred_at: '120' }).success).toBe(false)
    expect(recordEntry.safeParse({ ...base, occurred_at: '2026' }).success).toBe(false)
    expect(recordEntry.safeParse({ ...base, occurred_at: 'Jan 5 2026' }).success).toBe(false)
    expect(recordEntry.safeParse({ ...base, occurred_at: '2026-07-24T10:00:00Z' }).success).toBe(
      true,
    )
    expect(
      recordEntry.safeParse({ ...base, occurred_at: '2026-07-24T10:00:00-03:00' }).success,
    ).toBe(true)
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

  it('a correction with liters 0 IS the delete (#22) — fractions and negatives never are', () => {
    expect(correctEntry.safeParse({ id: ID, liters: 0 }).success).toBe(true)
    expect(correctEntry.safeParse({ id: ID, liters: 250 }).success).toBe(true)
    expect(correctEntry.safeParse({ id: ID, liters: -1 }).success).toBe(false)
    expect(correctEntry.safeParse({ id: ID, liters: 2.5 }).success).toBe(false)
  })

  it('setRunDelivery states the end state as a real boolean', () => {
    expect(setRunDelivery.safeParse({ delivered: true }).success).toBe(true)
    expect(setRunDelivery.safeParse({ delivered: false }).success).toBe(true)
    expect(setRunDelivery.safeParse({}).success).toBe(false)
    expect(setRunDelivery.safeParse({ delivered: 'yes' }).success).toBe(false)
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
