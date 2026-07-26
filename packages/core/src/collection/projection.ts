/**
 * The ledger's projection rules, as pure functions (domain 6 + C3 + C6 + F3).
 *
 * The ledger is append-only: a correction, a conflict resolution and a loose-collection decision are all
 * NEW events that name the events they replace. Reading it therefore means answering ONE question — which
 * event currently holds the value — and that answer is what everything else in the slice is built on.
 *
 * `id` is a uuidv7 everywhere in this system, so a plain string comparison IS chronological order. No
 * clock is consulted here: `occurred_at` is the client's and never decides a value (§ordenação).
 */

export interface LedgerEvent {
  id: string
  /** Null ONLY for an admin conflict resolution — the dairy's value belongs to no run. */
  runId: string | null
  /** Null = a loose collection nobody has attributed yet (C6). */
  producerId: string | null
  liters: number
  /** [] = an original measurement · 1 = a correction · N = a conflict resolution. */
  supersedesIds: string[]
  origin: 'driver' | 'admin'
}

export interface SnapshotProducer {
  producerId: string
  producerName: string
  localityId: string
  localityName: string
}

export interface RunProducerRow {
  producerId: string
  name: string
  /** null = never recorded. A recorded 0 is a value, not an absence (F3). */
  liters: number | null
  entryId: string | null
  /**
   * The winning value came from OUTSIDE the run — the chain left the run's own latest event, in
   * practice through an admin conflict resolution (`runId: null`). An in-run correction is itself
   * the run's latest event, so it shows `replaced: false`: this flag is NOT a "was corrected" badge.
   */
  replaced: boolean
}

export interface RunLocalityProjection {
  localityId: string
  localityName: string
  subtotalLiters: number
  /** At least one producer of this locality carries a value — including a deliberate zero. */
  visited: boolean
  producers: RunProducerRow[]
}

export interface RunProjection {
  localities: RunLocalityProjection[]
  /**
   * The run's loose collections, each at its CURRENT event (linked, discarded or still waiting).
   * `originId` is the driver's original event — where the note and the capture time live, and what the
   * admin's decision addresses; `entryId` is whatever holds the value now.
   */
  loose: { entryId: string; originId: string; liters: number; producerId: string | null }[]
  /** Snapshot producers plus LINKED loose collections. An unattributed one counts nowhere (C6). */
  totalLiters: number
  recordedCount: number
  pendingCount: number
}

/** The events no other event replaces — "the current value" for the whole set (C3). */
export function currentEvents<T extends LedgerEvent>(events: T[]): T[] {
  const replaced = new Set(events.flatMap((event) => event.supersedesIds))
  return events.filter((event) => !replaced.has(event.id))
}

/** The latest event per producer, by uuidv7 order. Used where "the last one wins" (tela 06). */
export function latestPerProducer<T extends LedgerEvent>(events: T[]): Map<string, T> {
  const latest = new Map<string, T>()
  for (const event of events) {
    if (event.producerId === null) continue
    const current = latest.get(event.producerId)
    if (!current || event.id > current.id) latest.set(event.producerId, event)
  }
  return latest
}

/**
 * Who replaces whom, resolved ONCE: superseded id -> the event that wins the right to replace it.
 *
 * The election is unchanged — when several events replace the SAME event, the one with the highest id
 * wins, the same uuidv7 recency rule as `latestPerProducer` — it is simply decided in one pass instead
 * of being re-decided on every hop of every chain. That matters because the callers walk one chain PER
 * PRODUCER over the whole day's ledger: re-scanning made a page of runs O(producers x events x hops)
 * of synchronous CPU on a single-threaded event loop, which is invisible at the default limit of 20
 * and a multi-second handler at 200.
 */
export type SuccessorIndex<T extends LedgerEvent> = Map<string, T>

export function indexSuccessors<T extends LedgerEvent>(events: T[]): SuccessorIndex<T> {
  const best: SuccessorIndex<T> = new Map()
  for (const event of events) {
    for (const supersededId of event.supersedesIds) {
      const current = best.get(supersededId)
      if (!current || event.id > current.id) best.set(supersededId, event)
    }
  }
  return best
}

/**
 * Walks forward from an event to whatever replaced it, and from there to whatever replaced THAT. The
 * chain is finite because a successor is always minted after its predecessors, so it can never point
 * back — and the loop is bounded by the event count regardless, so a corrupt cycle cannot hang a read.
 *
 * `index` is `indexSuccessors(events)` and defaults to it, so a single call reads exactly as before. A
 * caller resolving MANY chains over the same ledger builds it once and hands it in.
 */
export function resolveValue<T extends LedgerEvent>(
  start: T,
  events: T[],
  index: SuccessorIndex<T> = indexSuccessors(events),
): T {
  let current = start
  for (let hop = 0; hop < events.length; hop++) {
    const successor = index.get(current.id)
    if (!successor) return current
    current = successor
  }
  return current
}

/**
 * The run's numbers without its layout — what a LIST row needs. Same rules as `projectRun` (last event
 * per producer, follow the chain, count a loose collection only once it is linked), minus the snapshot:
 * a list of 200 runs must not load 200 rosters to print a total.
 */
export function summarizeRun(input: { runId: string; events: LedgerEvent[] }): {
  totalLiters: number
  recordedCount: number
} {
  const own = input.events.filter((event) => event.runId === input.runId)
  const looseOrigins = own.filter(
    (event) => event.producerId === null && event.supersedesIds.length === 0,
  )

  // Everything downstream of a loose collection belongs to the loose half and to nothing else. Its
  // link NAMES a producer and belongs to this run, so without this the producer half would elect it
  // as that producer's measurement and the same litres would be counted twice — the snapshot is what
  // spares `projectRun` from that, and a summary has none. The claim is TRANSITIVE: the admin may
  // correct the link afterwards, and claiming only the chain's end would leave the link electable.
  const claimed = new Set(looseOrigins.map((event) => event.id))
  for (let hop = 0; hop < input.events.length; hop++) {
    const before = claimed.size
    for (const event of input.events) {
      if (event.supersedesIds.some((id) => claimed.has(id))) claimed.add(event.id)
    }
    // A fixpoint, not a walk: the chain is followed however the events happen to be ordered, and the
    // bound means a corrupt cycle cannot hang a read — the same stance as `resolveValue`.
    if (claimed.size === before) break
  }

  let totalLiters = 0
  let recordedCount = 0
  // One pass for every chain this function walks, instead of one scan per hop per producer.
  const successors = indexSuccessors(input.events)

  // What the run measured: its own events minus the loose chains, elected by recency exactly as
  // `projectRun` elects them, then followed forward — the winning value may live outside the run.
  for (const mine of latestPerProducer(own.filter((event) => !claimed.has(event.id))).values()) {
    totalLiters += resolveValue(mine, input.events, successors).liters
    recordedCount++
  }

  // Litres nobody has attributed yet count nowhere; once linked they count once, and only here (C6).
  for (const loose of looseOrigins) {
    const winner = resolveValue(loose, input.events, successors)
    if (winner.producerId !== null) totalLiters += winner.liters
  }

  return { totalLiters, recordedCount }
}

/**
 * The run's account of itself: every snapshot producer inside its locality, carrying the value that is
 * current TODAY — following corrections and the dairy's conflict decisions, which live outside the run.
 * A producer the snapshot never had (a linked loose collection) is not invented into a locality; it
 * shows up in `loose` and in the total, which is exactly what "conta depois de vinculada" means (C6).
 *
 * The two event parameters make the read contract a compile error instead of a JSDoc plea: forgetting
 * the successors used to be a silently wrong `totalLiters`, now it does not compile.
 */
export function projectRun(input: {
  runId: string
  snapshot: SnapshotProducer[]
  /** Every event whose `runId` is this run's — measurements, re-records and in-run corrections. */
  runEvents: LedgerEvent[]
  /**
   * The transitive closure of events replacing `runEvents`, wherever they live: corrections from
   * other runs and admin conflict resolutions (`runId: null`), which never appear in `runEvents`.
   * May overlap `runEvents` (an in-run correction is both); duplicates by id are ignored.
   */
  successors: LedgerEvent[]
}): RunProjection {
  const byId = new Map<string, LedgerEvent>()
  for (const event of [...input.runEvents, ...input.successors]) byId.set(event.id, event)
  const events = [...byId.values()]

  // C3: only the run's own events can be elected as a producer's measurement. The filter is kept as
  // defense-in-depth — a loosened read query handing cross-run rows through `runEvents` must never
  // auto-resolve a conflict.
  const own = events.filter((event) => event.runId === input.runId)
  const latest = latestPerProducer(own)
  // One pass for every chain below — a roster of N producers used to cost N scans of the ledger.
  const successors = indexSuccessors(events)

  const byLocality = new Map<string, RunLocalityProjection>()
  let totalLiters = 0
  let recordedCount = 0
  let pendingCount = 0

  for (const producer of input.snapshot) {
    let locality = byLocality.get(producer.localityId)
    if (!locality) {
      locality = {
        localityId: producer.localityId,
        localityName: producer.localityName,
        subtotalLiters: 0,
        visited: false,
        producers: [],
      }
      byLocality.set(producer.localityId, locality)
    }

    const mine = latest.get(producer.producerId)
    if (!mine) {
      locality.producers.push({
        producerId: producer.producerId,
        name: producer.producerName,
        liters: null,
        entryId: null,
        replaced: false,
      })
      pendingCount++
      continue
    }

    const winner = resolveValue(mine, events, successors)
    locality.producers.push({
      producerId: producer.producerId,
      name: producer.producerName,
      liters: winner.liters,
      entryId: winner.id,
      replaced: winner.id !== mine.id,
    })
    locality.subtotalLiters += winner.liters
    locality.visited = true
    totalLiters += winner.liters
    recordedCount++
  }

  // A loose collection is followed to its current event too: the link carries the producer, the discard
  // carries a zero, and an untouched one is still itself.
  const loose = own
    .filter((event) => event.producerId === null && event.supersedesIds.length === 0)
    .map((origin) => {
      const winner = resolveValue(origin, events, successors)
      return {
        entryId: winner.id,
        originId: origin.id,
        liters: winner.liters,
        producerId: winner.producerId,
      }
    })

  for (const item of loose) {
    if (item.producerId !== null) totalLiters += item.liters
  }

  return {
    localities: [...byLocality.values()],
    loose,
    totalLiters,
    recordedCount,
    pendingCount,
  }
}
