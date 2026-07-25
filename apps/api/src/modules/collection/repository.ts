import { and, eq, sql } from 'drizzle-orm'
import type { Transaction } from '../catalog/repository'
import { localities, producers } from '../catalog/schema'
import type { NewCollectionEvent, NewRun, NewRunSnapshotProducer } from './schema'
import { collectionEvents, runSnapshotProducers, runs } from './schema'

/** Tenant-scoped Collection data access bound to a single executor (the service's transaction). */
export function collectionRepository(exec: Transaction) {
  return {
    async findRun(companyId: string, id: string) {
      const rows = await exec
        .select()
        .from(runs)
        .where(and(eq(runs.id, id), eq(runs.companyId, companyId)))
        .limit(1)
      return rows[0]
    },

    async insertRun(values: NewRun) {
      await exec.insert(runs).values(values)
    },

    /** The frozen roster. Empty is legitimate: a route whose localities carry no active producer. */
    async insertSnapshot(rows: NewRunSnapshotProducer[]) {
      if (rows.length > 0) await exec.insert(runSnapshotProducers).values(rows)
    },

    /**
     * Membership of the frozen roster. `run_snapshot_producers` carries NO company_id — its rows are
     * attributable to a tenant only through `run_id`, so this MUST be called with a run the caller has
     * already loaded tenant-scoped through `findRun`.
     */
    async snapshotHas(runId: string, producerId: string): Promise<boolean> {
      const rows = await exec
        .select({ producerId: runSnapshotProducers.producerId })
        .from(runSnapshotProducers)
        .where(
          and(
            eq(runSnapshotProducers.runId, runId),
            eq(runSnapshotProducers.producerId, producerId),
          ),
        )
        .limit(1)
      return rows.length > 0
    },

    /** Idempotency probe: the client's uuidv7 IS the event id, so finding it means this is a replay. */
    async findEvent(companyId: string, id: string) {
      const rows = await exec
        .select()
        .from(collectionEvents)
        .where(and(eq(collectionEvents.id, id), eq(collectionEvents.companyId, companyId)))
        .limit(1)
      return rows[0]
    },

    async insertEvent(values: NewCollectionEvent) {
      await exec.insert(collectionEvents).values(values)
    },

    /** Whether any event replaces this one — a superseded event is nobody's current value (C3). */
    async isSuperseded(companyId: string, id: string): Promise<boolean> {
      const rows = await exec
        .select({ id: collectionEvents.id })
        .from(collectionEvents)
        .where(
          and(
            eq(collectionEvents.companyId, companyId),
            sql`${collectionEvents.supersedesIds} @> ARRAY[${id}]::uuid[]`,
          ),
        )
        .limit(1)
      return rows.length > 0
    },

    /**
     * The current values of a (producer, date) pair — the raw material of a conflict. "Current" is the
     * same rule as everywhere: no other event replaces it. Grouping them into the parts a conflict is
     * counted over is the caller's job (`currentParts`), so that rule lives in exactly one place.
     *
     * A resolution is INCLUDED even though it belongs to no run. It is a current value of the pair, so
     * a run that hands in its measurement late genuinely contests it and the dairy can decide again
     * through the same endpoint. Filtering run-less events out here used to strand such a pair: two
     * current values in the ledger, and `no conflict for this producer and date` on the wire.
     */
    async currentValues(companyId: string, producerId: string, collectionDate: string) {
      return exec
        .select({
          id: collectionEvents.id,
          runId: collectionEvents.runId,
          liters: collectionEvents.liters,
        })
        .from(collectionEvents)
        .where(
          and(
            eq(collectionEvents.companyId, companyId),
            eq(collectionEvents.producerId, producerId),
            eq(collectionEvents.collectionDate, collectionDate),
            sql`not exists (
              select 1 from collection_events replacement
              where replacement.company_id = ${companyId}
                and ${collectionEvents.id} = any(replacement.supersedes_ids)
            )`,
          ),
        )
    },

    async markFinalized(companyId: string, id: string, at: Date) {
      await exec
        .update(runs)
        .set({ status: 'finalized', finalizedAt: at, updatedAt: at })
        .where(and(eq(runs.id, id), eq(runs.companyId, companyId)))
    },

    async markReopened(companyId: string, id: string, at: Date) {
      await exec
        .update(runs)
        .set({ status: 'in_progress', reopenedAt: at, updatedAt: at })
        .where(and(eq(runs.id, id), eq(runs.companyId, companyId)))
    },

    async setDelivery(companyId: string, id: string, deliveredAt: Date | null) {
      await exec
        .update(runs)
        .set({ deliveredAt, updatedAt: new Date() })
        .where(and(eq(runs.id, id), eq(runs.companyId, companyId)))
    },

    async activeProducerExists(companyId: string, producerId: string): Promise<boolean> {
      const rows = await exec
        .select({ id: producers.id })
        .from(producers)
        .where(
          and(
            eq(producers.companyId, companyId),
            eq(producers.id, producerId),
            eq(producers.active, true),
          ),
        )
        .limit(1)
      return rows.length > 0
    },

    async localityExists(companyId: string, localityId: string): Promise<boolean> {
      const rows = await exec
        .select({ id: localities.id })
        .from(localities)
        .where(and(eq(localities.companyId, companyId), eq(localities.id, localityId)))
        .limit(1)
      return rows.length > 0
    },
  }
}

export type CollectionRepository = ReturnType<typeof collectionRepository>
