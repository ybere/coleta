import type {
  ConflictsResult,
  LooseEntriesResult,
  RunDetailResult,
  RunsListParams,
  RunsListResult,
} from '@coleta/contracts'
import { type LedgerEvent, projectRun, summarizeRun } from '@coleta/core'
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Db } from '../catalog/repository'
import { localities, producers } from '../catalog/schema'
import { users } from '../identity/schema'
import { routes } from '../routes/schema'
import { currentParts } from './current-parts'
import { decodeCursor, encodeCursor } from './cursor'
import { collectionEvents, runSnapshotProducers, runs } from './schema'

/** Keyset page size when the caller omits `limit`. The contract schema already caps `limit` at 200. */
const DEFAULT_LIMIT = 20

/** Server-side paging params for the two admin queues — neither takes a filter of its own. */
interface QueueParams {
  cursor?: string
  limit?: number
}

/**
 * "No other event of this tenant replaces me" — the ONE definition of a current event, in SQL. The
 * projection in @coleta/core says the same thing in memory, and `currentValues` on the write side says
 * it in the repository; this is what keeps a QUEUE from having to load the whole ledger to know what is
 * still open.
 */
const stillCurrent = (companyId: string) => sql`not exists (
  select 1 from collection_events replacement
  where replacement.company_id = ${companyId}
    and ${collectionEvents.id} = any(replacement.supersedes_ids)
)`

/** Rows to the shape @coleta/core reasons about. The projection knows no columns, only the ledger. */
const toLedgerEvents = (
  rows: {
    id: string
    runId: string | null
    producerId: string | null
    liters: number
    supersedesIds: string[]
    origin: 'driver' | 'admin'
  }[],
): LedgerEvent[] => rows

/**
 * Collection read side — tenant-scoped, mirroring `routesQueries`. Every method filters by `companyId`;
 * `runDetail` returns `null` for an unknown or foreign run and the HTTP layer maps that to 404.
 *
 * The projection itself is NOT SQL: these methods load the ledger rows a run touches and hand them to
 * @coleta/core, so "which event holds the value" is decided in one tested place rather than in a query.
 *
 * `run_snapshot_producers` carries no company_id of its own, so it is only ever read by run ids that
 * came out of a `runs` query already filtered by the tenant — the same rule the write side follows.
 */
export function collectionQueries(db: Db) {
  /** Every event that can influence the given days: the runs' own, and whatever replaced any of them. */
  const eventsTouching = async (companyId: string, dates: string[]) => {
    if (dates.length === 0) return []
    return (
      db
        .select({
          id: collectionEvents.id,
          runId: collectionEvents.runId,
          producerId: collectionEvents.producerId,
          liters: collectionEvents.liters,
          supersedesIds: collectionEvents.supersedesIds,
          origin: collectionEvents.origin,
        })
        .from(collectionEvents)
        .where(
          and(
            eq(collectionEvents.companyId, companyId),
            inArray(collectionEvents.collectionDate, dates),
          ),
        )
        // The projection preserves the order it is handed, so the loose queue's order is this one.
        // uuidv7 means ordering by id is ordering by capture — and an unordered read would let the
        // same screen come back in a different order on the next load.
        .orderBy(asc(collectionEvents.id))
    )
  }

  return {
    /**
     * A page of runs, newest day first, keyset by (collection_date, id) — the pair the cursor carries.
     * Totals come from ONE ledger read over the page's days: a run's numbers depend on events that may
     * live outside it (a dairy resolution belongs to no run), so the day is the unit that closes over
     * everything, and the page is capped at 200 rows.
     */
    async listRuns(companyId: string, query: RunsListParams): Promise<RunsListResult> {
      const limit = query.limit ?? DEFAULT_LIMIT
      const where: (SQL | undefined)[] = [eq(runs.companyId, companyId)]
      if (query.date) where.push(eq(runs.collectionDate, query.date))
      if (query.route_id) where.push(eq(runs.routeId, query.route_id))
      if (query.status) where.push(eq(runs.status, query.status))
      if (query.cursor) {
        const { date, id } = decodeCursor(query.cursor)
        where.push(sql`(${runs.collectionDate}, ${runs.id}) < (${date}::date, ${id}::uuid)`)
      }

      const rows = await db
        .select({
          runId: runs.id,
          collectionDate: runs.collectionDate,
          status: runs.status,
          reopenedAt: runs.reopenedAt,
          deliveredAt: runs.deliveredAt,
          routeId: routes.id,
          routeName: routes.name,
          driverId: users.id,
          driverName: users.name,
        })
        .from(runs)
        .innerJoin(routes, eq(routes.id, runs.routeId))
        .innerJoin(users, eq(users.id, runs.driverId))
        .where(and(...where))
        .orderBy(desc(runs.collectionDate), desc(runs.id))
        .limit(limit + 1)

      const page = rows.slice(0, limit)
      const runIds = page.map((row) => row.runId)
      const dates = [...new Set(page.map((row) => row.collectionDate))]

      const [events, snapshotCounts] = await Promise.all([
        eventsTouching(companyId, dates),
        runIds.length > 0
          ? db
              .select({ runId: runSnapshotProducers.runId, value: sql<number>`count(*)::int` })
              .from(runSnapshotProducers)
              .where(inArray(runSnapshotProducers.runId, runIds))
              .groupBy(runSnapshotProducers.runId)
          : Promise.resolve([]),
      ])
      const producersTotal = new Map(snapshotCounts.map((row) => [row.runId, row.value]))
      const ledger = toLedgerEvents(events)

      const items = page.map((row) => {
        const summary = summarizeRun({ runId: row.runId, events: ledger })
        return {
          run_id: row.runId,
          collection_date: row.collectionDate,
          status: row.status,
          reopened: row.reopenedAt !== null,
          delivery: row.deliveredAt !== null ? ('delivered' as const) : ('pending' as const),
          route: { id: row.routeId, name: row.routeName },
          driver: { id: row.driverId, name: row.driverName },
          total_liters: summary.totalLiters,
          recorded_count: summary.recordedCount,
          producers_total: producersTotal.get(row.runId) ?? 0,
        }
      })

      const last = page.at(-1)
      return {
        items,
        // A row past the page is what proves more remain — never `page.length === limit`, which
        // would hand the client one more round-trip to discover an empty page.
        next_cursor:
          rows.length > limit && last ? encodeCursor(last.collectionDate, last.runId) : null,
      }
    },

    /**
     * The run as the admin reads it (tela 10's numbers, plus the surface a correction acts on). The
     * localities come from the FROZEN snapshot, never from the route's current composition — that is
     * the whole point of freezing it (§3.6).
     */
    async runDetail(companyId: string, runId: string): Promise<RunDetailResult | null> {
      const driverUsers = alias(users, 'driver_users')
      const [row] = await db
        .select({
          collectionDate: runs.collectionDate,
          status: runs.status,
          reopenedAt: runs.reopenedAt,
          finalizedAt: runs.finalizedAt,
          deliveredAt: runs.deliveredAt,
          routeId: routes.id,
          routeName: routes.name,
          driverId: driverUsers.id,
          driverName: driverUsers.name,
        })
        .from(runs)
        .innerJoin(routes, eq(routes.id, runs.routeId))
        .innerJoin(driverUsers, eq(driverUsers.id, runs.driverId))
        .where(and(eq(runs.id, runId), eq(runs.companyId, companyId)))
        .limit(1)
      // The tenant guard for everything below: the reads that follow key on `runId` alone, and
      // `run_snapshot_producers` has no company_id to filter them by.
      if (!row) return null

      const [snapshot, events, looseRows] = await Promise.all([
        db
          .select({
            producerId: runSnapshotProducers.producerId,
            producerName: runSnapshotProducers.producerName,
            localityId: runSnapshotProducers.localityId,
            localityName: runSnapshotProducers.localityName,
          })
          .from(runSnapshotProducers)
          .where(eq(runSnapshotProducers.runId, runId))
          // `projectRun` groups localities in the order it meets them and keeps the producers in
          // the order given, so THIS is the order of tela 10's rows. The frozen roster has no
          // position column of its own, and an unordered read would reshuffle the screen at random.
          //
          // The two IDs are the TIE-BREAK, and they are not decoration: homonyms exist in a dairy —
          // two "Sítio São José", two "Zé" — and ordering by name alone hands their relative order
          // back to postgres, reintroducing exactly the nondeterminism this ORDER BY was added to
          // kill. Worse for localities: without it, rows of two same-named localities can interleave
          // and the screen's GROUP order changes between two loads.
          .orderBy(
            asc(runSnapshotProducers.localityName),
            asc(runSnapshotProducers.localityId),
            asc(runSnapshotProducers.producerName),
            asc(runSnapshotProducers.producerId),
          ),
        eventsTouching(companyId, [row.collectionDate]),
        // The driver's ORIGINAL loose events — where the note and the capture time live.
        db
          .select({
            id: collectionEvents.id,
            note: collectionEvents.note,
            occurredAt: collectionEvents.occurredAt,
          })
          .from(collectionEvents)
          .where(
            and(
              eq(collectionEvents.runId, runId),
              sql`${collectionEvents.producerId} is null`,
              sql`${collectionEvents.supersedesIds} = '{}'::uuid[]`,
            ),
          ),
      ])

      // `projectRun` takes the run's own events and the successors SEPARATELY, so that omitting the
      // successors is a compile error rather than a silently wrong total. `eventsTouching` returns the
      // superset; partition it. Overlap is allowed — the projection dedups by id.
      const ledger = toLedgerEvents(events)
      const projection = projectRun({
        runId,
        snapshot,
        runEvents: ledger.filter((event) => event.runId === runId),
        successors: ledger.filter((event) => event.runId !== runId),
      })
      // Keyed by the ORIGIN: a resolved loose collection's current event is the admin's decision, and
      // the admin still needs to read what the driver wrote on the original.
      const looseMeta = new Map(looseRows.map((loose) => [loose.id, loose]))

      return {
        run_id: runId,
        collection_date: row.collectionDate,
        status: row.status,
        reopened: row.reopenedAt !== null,
        finalized_at: row.finalizedAt?.toISOString() ?? null,
        delivery: row.deliveredAt !== null ? 'delivered' : 'pending',
        route: { id: row.routeId, name: row.routeName },
        driver: { id: row.driverId, name: row.driverName },
        total_liters: projection.totalLiters,
        recorded_count: projection.recordedCount,
        pending_count: projection.pendingCount,
        localities: projection.localities.map((locality) => ({
          locality_id: locality.localityId,
          locality_name: locality.localityName,
          subtotal_liters: locality.subtotalLiters,
          visited: locality.visited,
          producers: locality.producers.map((producer) => ({
            producer_id: producer.producerId,
            name: producer.name,
            liters: producer.liters,
            entry_id: producer.entryId,
            replaced: producer.replaced,
          })),
        })),
        loose_entries: projection.loose.map((loose) => {
          const meta = looseMeta.get(loose.originId)
          return {
            entry_id: loose.entryId,
            liters: loose.liters,
            note: meta?.note ?? null,
            occurred_at: (meta?.occurredAt ?? new Date()).toISOString(),
            producer_id: loose.producerId,
          }
        }),
      }
    },

    /** The run an event belongs to — what a correction needs in order to answer with the run detail. */
    async runOfEntry(companyId: string, entryId: string): Promise<string | null> {
      const [row] = await db
        .select({ runId: collectionEvents.runId })
        .from(collectionEvents)
        .where(and(eq(collectionEvents.id, entryId), eq(collectionEvents.companyId, companyId)))
        .limit(1)
      return row?.runId ?? null
    },

    /**
     * The open conflicts (tela 26): (producer, date) pairs carrying two or more current PARTS (C3).
     * Two measurements inside ONE run are not a conflict — there the last one wins — so a run
     * contributes exactly one part, never a plain row count.
     *
     * A conflict-resolution event has `run_id NULL` and counts as a part OF ITS OWN. That is what lets
     * a resolved pair re-open when a late entry arrives from a third run: resolution + late entry = 2
     * parts = a conflict again. This MUST match `currentParts` on the write side
     * (`collection/current-parts.ts`), or the queue and the endpoint disagree about what a conflict is —
     * the queue would hide a pair that `resolveConflict` happily resolves.
     *
     * CONSEQUENCE for the display below: a run-less part has no run, therefore no driver and no route.
     * The measurement read LEFT-joins the run, and the contract admits a null `driver`/`route_name` —
     * inner-joining would drop every resolution from the list while `pending_total` kept counting it.
     *
     * The client receives them flat and newest-first; grouping them into per-day action blocks is the
     * web's job, the same way the routes changelog ships structure and the client writes the sentence.
     */
    async listConflicts(companyId: string, query: QueueParams): Promise<ConflictsResult> {
      const limit = query.limit ?? DEFAULT_LIMIT
      const openPairs = [
        eq(collectionEvents.companyId, companyId),
        isNotNull(collectionEvents.producerId),
        stillCurrent(companyId),
      ]
      const pageWhere = [...openPairs]
      if (query.cursor) {
        const { date, id } = decodeCursor(query.cursor)
        pageWhere.push(
          sql`(${collectionEvents.collectionDate}, ${collectionEvents.producerId}) < (${date}::date, ${id}::uuid)`,
        )
      }

      // A NEW builder per call, deliberately: drizzle's select methods mutate and return `this`, so
      // reusing one would let the page's `limit` leak into the badge's `count(*)` and cap it.
      const pairsQuery = (where: (SQL | undefined)[]) =>
        db
          .select({
            producerId: collectionEvents.producerId,
            collectionDate: collectionEvents.collectionDate,
          })
          .from(collectionEvents)
          .where(and(...where))
          .groupBy(collectionEvents.producerId, collectionEvents.collectionDate)
          // One part per run, plus one part for EACH run-less event (a resolution belongs to no run and
          // cannot be reduced against siblings). `count(distinct x)` ignores NULLs in Postgres, which is
          // exactly why the run-less ones have to be counted separately rather than folded in.
          .having(
            sql`count(distinct ${collectionEvents.runId})
              + count(*) filter (where ${collectionEvents.runId} is null) >= 2`,
          )

      const [rows, totalRows] = await Promise.all([
        pairsQuery(pageWhere)
          .orderBy(desc(collectionEvents.collectionDate), desc(collectionEvents.producerId))
          .limit(limit + 1),
        // The badge counts EVERY open conflict, so it ignores the cursor: it is the size of the queue,
        // not of what is left of it.
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(pairsQuery(openPairs).as('open_conflicts')),
      ])

      const page = rows.slice(0, limit)
      const pendingTotal = totalRows[0]?.value ?? 0
      if (page.length === 0) return { items: [], next_cursor: null, pending_total: pendingTotal }

      // One read for every measurement of the page's pairs. The page is capped at 200, so the OR chain
      // is bounded; a tuple IN-list has no drizzle builder and would buy nothing here.
      const measurementRows = await db
        .select({
          id: collectionEvents.id,
          runId: collectionEvents.runId,
          liters: collectionEvents.liters,
          createdAt: collectionEvents.createdAt,
          producerId: collectionEvents.producerId,
          collectionDate: collectionEvents.collectionDate,
          producerName: producers.name,
          localityName: localities.name,
          driverId: users.id,
          driverName: users.name,
          routeName: routes.name,
        })
        .from(collectionEvents)
        .innerJoin(producers, eq(producers.id, collectionEvents.producerId))
        .innerJoin(localities, eq(localities.id, producers.localityId))
        .leftJoin(runs, eq(runs.id, collectionEvents.runId))
        .leftJoin(routes, eq(routes.id, runs.routeId))
        .leftJoin(users, eq(users.id, runs.driverId))
        .where(
          and(
            eq(collectionEvents.companyId, companyId),
            stillCurrent(companyId),
            or(
              ...page.map((pair) =>
                and(
                  eq(collectionEvents.producerId, pair.producerId as string),
                  eq(collectionEvents.collectionDate, pair.collectionDate),
                ),
              ),
            ),
          ),
        )

      const items = page.map((pair) => {
        const forPair = measurementRows.filter(
          (row) => row.producerId === pair.producerId && row.collectionDate === pair.collectionDate,
        )
        // The SAME reduction the write side applies before it accepts a resolution.
        const parts = currentParts(forPair).sort((a, b) => (a.id < b.id ? -1 : 1))
        const first = forPair[0]
        return {
          collection_date: pair.collectionDate,
          producer: { id: pair.producerId as string, name: first?.producerName ?? '' },
          locality_name: first?.localityName ?? '',
          measurements: parts.map((row) => ({
            entry_id: row.id,
            liters: row.liters,
            // Both null together: they come from the run, and a resolution belongs to none.
            driver:
              row.driverId && row.driverName ? { id: row.driverId, name: row.driverName } : null,
            route_name: row.routeName,
            recorded_at: row.createdAt.toISOString(),
          })),
        }
      })

      const last = page.at(-1)
      return {
        items,
        next_cursor:
          rows.length > limit && last
            ? encodeCursor(last.collectionDate, last.producerId as string)
            : null,
        pending_total: pendingTotal,
      }
    },

    /**
     * The loose-collection queue (tela 27). `liters > 0` is what excludes a DISCARD: a discard is a
     * superseding zero, and a zero-litre loose collection has nothing to review — the same rule that
     * made it impossible at capture time (C6). A LINK excludes itself by carrying a producer.
     */
    async listLooseEntries(companyId: string, query: QueueParams): Promise<LooseEntriesResult> {
      const limit = query.limit ?? DEFAULT_LIMIT
      const pending = [
        eq(collectionEvents.companyId, companyId),
        isNull(collectionEvents.producerId),
        gt(collectionEvents.liters, 0),
        stillCurrent(companyId),
      ]
      const pageWhere = [...pending]
      if (query.cursor) {
        const { date, id } = decodeCursor(query.cursor)
        pageWhere.push(
          sql`(${collectionEvents.collectionDate}, ${collectionEvents.id}) < (${date}::date, ${id}::uuid)`,
        )
      }

      const [rows, totals] = await Promise.all([
        db
          .select({
            id: collectionEvents.id,
            liters: collectionEvents.liters,
            collectionDate: collectionEvents.collectionDate,
            occurredAt: collectionEvents.occurredAt,
            note: collectionEvents.note,
            lat: collectionEvents.lat,
            lng: collectionEvents.lng,
            localityName: localities.name,
            driverId: users.id,
            driverName: users.name,
            routeId: routes.id,
            routeName: routes.name,
          })
          .from(collectionEvents)
          // A loose collection is always captured INSIDE a run, so here the run really is mandatory.
          .innerJoin(runs, eq(runs.id, collectionEvents.runId))
          .innerJoin(routes, eq(routes.id, runs.routeId))
          .innerJoin(users, eq(users.id, runs.driverId))
          .leftJoin(localities, eq(localities.id, collectionEvents.localityId))
          .where(and(...pageWhere))
          .orderBy(desc(collectionEvents.collectionDate), desc(collectionEvents.id))
          .limit(limit + 1),
        // Both badges, cursor-free for the same reason as the conflicts one: they size the queue.
        db
          .select({
            count: sql<number>`count(*)::int`,
            liters: sql<number>`coalesce(sum(${collectionEvents.liters}), 0)::int`,
          })
          .from(collectionEvents)
          .where(and(...pending)),
      ])

      const page = rows.slice(0, limit)
      const last = page.at(-1)
      return {
        items: page.map((row) => ({
          entry_id: row.id,
          liters: row.liters,
          collection_date: row.collectionDate,
          occurred_at: row.occurredAt.toISOString(),
          note: row.note,
          lat: row.lat,
          lng: row.lng,
          locality_name: row.localityName,
          driver: { id: row.driverId, name: row.driverName },
          route: { id: row.routeId, name: row.routeName },
        })),
        next_cursor:
          rows.length > limit && last ? encodeCursor(last.collectionDate, last.id) : null,
        pending_total: totals[0]?.count ?? 0,
        pending_liters: totals[0]?.liters ?? 0,
      }
    },
  }
}

export type CollectionQueries = ReturnType<typeof collectionQueries>
