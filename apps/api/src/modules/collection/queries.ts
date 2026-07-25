import type { RunDetailResult, RunsListParams, RunsListResult } from '@coleta/contracts'
import { type LedgerEvent, projectRun, summarizeRun } from '@coleta/core'
import { and, asc, desc, eq, inArray, type SQL, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Db } from '../catalog/repository'
import { users } from '../identity/schema'
import { routes } from '../routes/schema'
import { decodeCursor, encodeCursor } from './cursor'
import { collectionEvents, runSnapshotProducers, runs } from './schema'

/** Keyset page size when the caller omits `limit`. The contract schema already caps `limit` at 200. */
const DEFAULT_LIMIT = 20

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
          .orderBy(asc(runSnapshotProducers.localityName), asc(runSnapshotProducers.producerName)),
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
  }
}

export type CollectionQueries = ReturnType<typeof collectionQueries>
