import { describe, expect, it } from 'vitest'
import { currentEvents, type LedgerEvent, projectRun, type SnapshotProducer } from '../src'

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
})

describe('projectRun', () => {
  it('separates "not recorded" from a deliberate zero (F3)', () => {
    const projection = projectRun({
      runId: RUN,
      snapshot,
      events: [
        event({ id: 'e1', producerId: 'p1', liters: 120 }),
        event({ id: 'e2', producerId: 'p2', liters: 0 }),
      ],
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
      events: [
        event({ id: 'e1', producerId: 'p1', liters: 100 }),
        event({ id: 'e2', producerId: 'p1', liters: 130 }),
      ],
    })
    expect(projection.localities[0]?.producers[0]).toMatchObject({ liters: 130, entryId: 'e2' })
    expect(projection.totalLiters).toBe(130)
  })

  it('follows the chain into an admin value that lives in NO run (decision 5)', () => {
    const projection = projectRun({
      runId: RUN,
      snapshot,
      events: [
        event({ id: 'mine', producerId: 'p1', liters: 245 }),
        event({ id: 'theirs', producerId: 'p1', liters: 230, runId: OTHER_RUN }),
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
      events: [event({ id: 'loose', liters: 120 })],
    })
    expect(pending.totalLiters).toBe(0)
    expect(pending.loose).toEqual([
      { entryId: 'loose', originId: 'loose', liters: 120, producerId: null },
    ])

    const linked = projectRun({
      runId: RUN,
      snapshot,
      events: [
        event({ id: 'loose', liters: 120 }),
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
      events: [
        event({ id: 'loose', liters: 120 }),
        event({ id: 'gone', liters: 0, origin: 'admin', supersedesIds: ['loose'] }),
      ],
    })
    expect(projection.totalLiters).toBe(0)
    expect(projection.loose).toEqual([
      { entryId: 'gone', originId: 'loose', liters: 0, producerId: null },
    ])
  })
})
