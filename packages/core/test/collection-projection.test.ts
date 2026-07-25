import { describe, expect, it } from 'vitest'
import {
  currentEvents,
  type LedgerEvent,
  projectRun,
  resolveValue,
  type SnapshotProducer,
  summarizeRun,
} from '../src'

const RUN = 'run-1'
const OTHER_RUN = 'run-2'

const snapshot: SnapshotProducer[] = [
  { producerId: 'p1', producerName: 'Jose', localityId: 'l1', localityName: 'Pe de Serra' },
  { producerId: 'p2', producerName: 'Maria', localityId: 'l1', localityName: 'Pe de Serra' },
  { producerId: 'p3', producerName: 'Benedita', localityId: 'l2', localityName: 'Boa Vista' },
]

const event = (over: Partial<LedgerEvent> & { id: string }): LedgerEvent => ({
  runId: RUN,
  producerId: null,
  liters: 0,
  supersedesIds: [],
  origin: 'driver',
  ...over,
})

describe('currentEvents', () => {
  it('drops every event another event replaces, whatever the chain length', () => {
    const events = [
      event({ id: 'e1', producerId: 'p1', liters: 100 }),
      event({ id: 'e2', producerId: 'p1', liters: 90, supersedesIds: ['e1'], origin: 'admin' }),
      event({ id: 'e3', producerId: 'p1', liters: 95, supersedesIds: ['e2'], origin: 'admin' }),
    ]
    expect(currentEvents(events).map((e) => e.id)).toEqual(['e3'])
  })

  it('one resolution replaces MANY measurements at once (F9)', () => {
    const events = [
      event({ id: 'a', producerId: 'p1', liters: 245 }),
      event({ id: 'b', producerId: 'p1', liters: 230, runId: OTHER_RUN }),
      event({
        id: 'c',
        producerId: 'p1',
        liters: 240,
        runId: null,
        origin: 'admin',
        supersedesIds: ['a', 'b'],
      }),
    ]
    expect(currentEvents(events).map((e) => e.id)).toEqual(['c'])
  })

  it('an empty ledger has no current events', () => {
    expect(currentEvents([])).toEqual([])
  })

  it('a supersedes pointing at an id that does not exist replaces nothing', () => {
    const events = [
      event({ id: 'e1', producerId: 'p1', liters: 100 }),
      event({ id: 'e2', producerId: 'p1', liters: 90, origin: 'admin', supersedesIds: ['ghost'] }),
    ]
    expect(currentEvents(events).map((e) => e.id)).toEqual(['e1', 'e2'])
  })
})

describe('resolveValue', () => {
  it('two successors of the same event: the later id wins, whatever the array order', () => {
    const base = event({ id: 'base', producerId: 'p1', liters: 100 })
    const early = event({
      id: 'b-early',
      producerId: 'p1',
      liters: 90,
      origin: 'admin',
      supersedesIds: ['base'],
    })
    const late = event({
      id: 'z-late',
      producerId: 'p1',
      liters: 95,
      origin: 'admin',
      supersedesIds: ['base'],
    })
    expect(resolveValue(base, [base, late, early]).id).toBe('z-late')
    expect(resolveValue(base, [base, early, late]).id).toBe('z-late')
  })
})

describe('projectRun', () => {
  it('separates "not recorded" from a deliberate zero (F3)', () => {
    const projection = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [
        event({ id: 'e1', producerId: 'p1', liters: 120 }),
        event({ id: 'e2', producerId: 'p2', liters: 0 }),
      ],
      successors: [],
    })
    const [firstLocality] = projection.localities
    expect(firstLocality?.producers).toEqual([
      { producerId: 'p1', name: 'Jose', liters: 120, entryId: 'e1', replaced: false },
      { producerId: 'p2', name: 'Maria', liters: 0, entryId: 'e2', replaced: false },
    ])
    expect(projection.recordedCount).toBe(2)
    expect(projection.pendingCount).toBe(1)
    expect(projection.totalLiters).toBe(120)
    expect(projection.localities[1]?.visited).toBe(false)
  })

  it('a re-record inside the same run wins by recency, with no supersedes (tela 06)', () => {
    const projection = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [
        event({ id: 'e1', producerId: 'p1', liters: 100 }),
        event({ id: 'e2', producerId: 'p1', liters: 130 }),
      ],
      successors: [],
    })
    expect(projection.localities[0]?.producers[0]).toMatchObject({ liters: 130, entryId: 'e2' })
    expect(projection.totalLiters).toBe(130)
  })

  it('recency is uuidv7 order, not array order', () => {
    const projection = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [
        event({ id: 'e2', producerId: 'p1', liters: 130 }),
        event({ id: 'e1', producerId: 'p1', liters: 100 }),
      ],
      successors: [],
    })
    expect(projection.localities[0]?.producers[0]).toMatchObject({ liters: 130, entryId: 'e2' })
    expect(projection.totalLiters).toBe(130)
  })

  it('a conflict across runs is never auto-resolved (C3)', () => {
    // `theirs` is fed through `runEvents` ON PURPOSE: it pins that even a loosened read query
    // handing cross-run rows to the projection can never get one elected as this run's value.
    const projection = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [
        event({ id: 'mine', producerId: 'p1', liters: 245 }),
        event({ id: 'theirs', producerId: 'p1', liters: 230, runId: OTHER_RUN }),
      ],
      successors: [],
    })
    expect(projection.localities[0]?.producers[0]).toMatchObject({
      liters: 245,
      entryId: 'mine',
      replaced: false,
    })
    expect(projection.totalLiters).toBe(245)
  })

  it('a correction to zero is a real value, not an absence (F3)', () => {
    // The in-run correction legitimately belongs to BOTH parameters; passing it in both also pins
    // that the overlap is harmless (deduplicated by id).
    const zero = event({
      id: 'e2',
      producerId: 'p1',
      liters: 0,
      origin: 'admin',
      supersedesIds: ['e1'],
    })
    const projection = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [event({ id: 'e1', producerId: 'p1', liters: 120 }), zero],
      successors: [zero],
    })
    expect(projection.localities[0]?.producers[0]).toMatchObject({ liters: 0, entryId: 'e2' })
    expect(projection.localities[0]?.visited).toBe(true)
    expect(projection.recordedCount).toBe(1)
    expect(projection.totalLiters).toBe(0)
  })

  it('an empty ledger projects every producer as pending', () => {
    const projection = projectRun({ runId: RUN, snapshot, runEvents: [], successors: [] })
    expect(projection.totalLiters).toBe(0)
    expect(projection.recordedCount).toBe(0)
    expect(projection.pendingCount).toBe(3)
    expect(projection.loose).toEqual([])
    expect(projection.localities.every((locality) => !locality.visited)).toBe(true)
  })

  it('follows the chain into an admin value that lives in NO run (decision 5)', () => {
    const projection = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [event({ id: 'mine', producerId: 'p1', liters: 245 })],
      successors: [
        event({
          id: 'dairy',
          producerId: 'p1',
          liters: 240,
          runId: null,
          origin: 'admin',
          supersedesIds: ['mine', 'theirs'],
        }),
      ],
    })
    expect(projection.localities[0]?.producers[0]).toMatchObject({
      liters: 240,
      entryId: 'dairy',
      replaced: true,
    })
    expect(projection.totalLiters).toBe(240)
  })

  it('a loose collection stays out of the total until it is linked (C6)', () => {
    const pending = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [event({ id: 'loose', liters: 120 })],
      successors: [],
    })
    expect(pending.totalLiters).toBe(0)
    expect(pending.loose).toEqual([
      { entryId: 'loose', originId: 'loose', liters: 120, producerId: null },
    ])

    const linked = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [event({ id: 'loose', liters: 120 })],
      successors: [
        event({
          id: 'link',
          liters: 120,
          producerId: 'p9',
          origin: 'admin',
          supersedesIds: ['loose'],
        }),
      ],
    })
    expect(linked.totalLiters).toBe(120)
    expect(linked.loose).toEqual([
      { entryId: 'link', originId: 'loose', liters: 120, producerId: 'p9' },
    ])
  })

  it('a discarded loose collection counts nowhere and shows as a zero', () => {
    const projection = projectRun({
      runId: RUN,
      snapshot,
      runEvents: [event({ id: 'loose', liters: 120 })],
      successors: [event({ id: 'gone', liters: 0, origin: 'admin', supersedesIds: ['loose'] })],
    })
    expect(projection.totalLiters).toBe(0)
    expect(projection.loose).toEqual([
      { entryId: 'gone', originId: 'loose', liters: 0, producerId: null },
    ])
  })
})

describe('summarizeRun', () => {
  /**
   * THE rule of this function: a run has ONE total, and the list row and the detail must print the
   * same one. `summarizeRun` and `projectRun` are two implementations of the same arithmetic — the
   * first without a snapshot, and it is the snapshot that keeps the second honest — so every case
   * below asserts them against each other as well as against a literal.
   */
  const bothAgree = (events: LedgerEvent[]) => {
    const summary = summarizeRun({ runId: RUN, events })
    const projection = projectRun({
      runId: RUN,
      snapshot,
      runEvents: events.filter((candidate) => candidate.runId === RUN),
      successors: events,
    })
    expect(summary).toEqual({
      totalLiters: projection.totalLiters,
      recordedCount: projection.recordedCount,
    })
    return summary
  }

  it('totals the current value per producer and counts what was recorded', () => {
    const summary = bothAgree([
      event({ id: 'e1', producerId: 'p1', liters: 100 }),
      event({ id: 'e2', producerId: 'p1', liters: 130 }),
      event({ id: 'e3', producerId: 'p2', liters: 0 }),
      event({ id: 'loose', liters: 50 }),
    ])
    expect(summary).toEqual({ totalLiters: 130, recordedCount: 2 })
  })

  it('follows a chain out of the run and counts a linked loose collection', () => {
    const summary = bothAgree([
      event({ id: 'mine', producerId: 'p1', liters: 245 }),
      event({
        id: 'dairy',
        producerId: 'p1',
        liters: 240,
        runId: null,
        origin: 'admin',
        supersedesIds: ['mine'],
      }),
      event({ id: 'loose', liters: 50 }),
      event({
        id: 'link',
        liters: 50,
        producerId: 'p9',
        origin: 'admin',
        supersedesIds: ['loose'],
      }),
    ])
    expect(summary).toEqual({ totalLiters: 290, recordedCount: 1 })
  })

  it('a correction of the OLDER of two records is the run value, in the list as in the detail', () => {
    // All three are reachable through the write side: a re-record supersedes nothing, so the first
    // measurement stays correctable. Electing over the run's ORIGINS alone would answer 120 here —
    // the re-record — while the detail answers 90, and one run would print two totals.
    const summary = bothAgree([
      event({ id: 'a', producerId: 'p1', liters: 100 }),
      event({ id: 'c', producerId: 'p1', liters: 120 }),
      event({ id: 'd', producerId: 'p1', liters: 90, origin: 'admin', supersedesIds: ['a'] }),
    ])
    expect(summary).toEqual({ totalLiters: 90, recordedCount: 1 })
  })

  it('a correction ON a linked loose collection is still counted exactly once', () => {
    // The chain out of a loose collection can be longer than one hop: the admin links it, and may
    // then correct the link. Claiming only the chain's endpoint for the loose half would leave the
    // link itself electable as p9's measurement, and the litres would be counted twice again.
    const summary = bothAgree([
      event({ id: 'loose', liters: 50 }),
      event({
        id: 'link',
        producerId: 'p9',
        liters: 50,
        origin: 'admin',
        supersedesIds: ['loose'],
      }),
      event({
        id: 'zfix',
        producerId: 'p9',
        liters: 40,
        origin: 'admin',
        supersedesIds: ['link'],
      }),
    ])
    expect(summary).toEqual({ totalLiters: 40, recordedCount: 0 })
  })
})
