import type {
  CorrectEntry,
  RecordEntry,
  RecordLooseEntry,
  ResolveConflict,
  ResolveLooseEntry,
  SetRunDelivery,
  StartRun,
} from '@coleta/contracts'
import { reject } from '../../lib/domain-error'
import type { Db } from '../catalog/repository'
import type { CreateOutcome } from '../catalog/service'
import { resolveRoster } from '../routes/roster'
import { currentParts } from './current-parts'
import type { CollectionRepository } from './repository'
import { collectionRepository } from './repository'
import type { CollectionEvent, Run } from './schema'

/** The client's clock when it sent one, the server's when it did not — display only (§ordenação). */
const occurredAtOf = (occurredAt: string | undefined): Date =>
  occurredAt ? new Date(occurredAt) : new Date()

/** The optional half of a loose collection — whatever the driver managed to type in the field (C6). */
const looseDetails = (cmd: RecordLooseEntry) => ({
  note: cmd.note ?? null,
  localityId: cmd.locality_id ?? null,
  lat: cmd.lat ?? null,
  lng: cmd.lng ?? null,
})

/** What the admin's decision states about the loose collection: whose litres, and how many (F10). */
const looseDecision = (cmd: ResolveLooseEntry, entry: CollectionEvent) =>
  cmd.action === 'link'
    ? { producerId: cmd.producer_id, liters: entry.liters }
    : { producerId: null, liters: 0 }

/**
 * The two things a link must be true of. Refuses; the caller may assume both afterwards.
 *
 * The producer must be ACTIVE, unlike `recordEntry`, which only asks the frozen snapshot: a producer in
 * the snapshot was visited and the milk exists, whereas linking is a fresh act of filing. And the run
 * must NOT already carry the producer — it would then have a line of its own, so `projectRun` would
 * count the same litres twice, once on that line and once in `loose`. What the admin wants in that case
 * is a correction of the producer's entry, not a link.
 *
 * `entry` comes from `withEntry` company-scoped, which is what makes its run's snapshot — a table with
 * no company_id of its own — attributable to this tenant.
 */
const assertLinkable = async (
  repo: CollectionRepository,
  companyId: string,
  entry: CollectionEvent,
  producerId: string,
): Promise<void> => {
  if (!(await repo.activeProducerExists(companyId, producerId))) reject('producer not found')
  if (entry.runId && (await repo.snapshotHas(entry.runId, producerId))) {
    reject('producer already in run snapshot')
  }
}

/**
 * The idempotency probe for a write ADDRESSED to a run. The client mints the uuidv7 and it IS the
 * resource id, so finding it means this is a replay — but only if the row names THIS run. The same id
 * against a DIFFERENT run is another measurement wearing a taken id, and both alternatives are wrong:
 * answering `created: false` drops it in silence (the offline outbox makes exactly that retry
 * ordinary), and inserting violates the primary key with a 500 the client cannot act on.
 */
const isReplayOf = async (
  repo: CollectionRepository,
  companyId: string,
  runId: string,
  id: string,
): Promise<boolean> => {
  const existing = await repo.findEvent(companyId, id)
  if (!existing) return false
  if (existing.runId !== runId) reject('entry belongs to another run')
  return true
}

/**
 * Collection write side. Every write runs inside ONE db.transaction; the tenant and the author always
 * come from the caller, never from the payload; and the client's uuidv7 IS the idempotency key, so a
 * replay answers `created: false` and writes nothing.
 *
 * NOTHING here updates a measurement. The ledger is append-only — a correction is another row (T5).
 */
export function createCollectionService(db: Db) {
  /**
   * The one way into an existing run: open the transaction, load the run TENANT-SCOPED, refuse if it
   * is absent. `run_snapshot_producers` carries no company_id of its own, so this row is what makes
   * everything the body then reads or writes attributable to a tenant.
   */
  const withRun = <T>(
    companyId: string,
    runId: string,
    body: (repo: CollectionRepository, run: Run) => Promise<T>,
  ): Promise<T> =>
    db.transaction(async (tx) => {
      const repo = collectionRepository(tx)
      const run = await repo.findRun(companyId, runId)
      if (!run) reject('run not found')
      return body(repo, run)
    })

  /**
   * The same seam for the admin's writes, which address an EVENT rather than a run: open the
   * transaction, load the event TENANT-SCOPED, refuse if it is absent. Everything the body then
   * derives — the run, the producer, the day — comes off a row that already belongs to the tenant.
   */
  const withEntry = <T>(
    companyId: string,
    entryId: string,
    body: (repo: CollectionRepository, entry: CollectionEvent) => Promise<T>,
  ): Promise<T> =>
    db.transaction(async (tx) => {
      const repo = collectionRepository(tx)
      const entry = await repo.findEvent(companyId, entryId)
      if (!entry) reject('entry not found')
      return body(repo, entry)
    })

  return {
    /**
     * Freezes the roster as it stands right now (§3.6). The resolution runs BEFORE the transaction: a
     * run is "the composition at start", the routes slice already defends composition writes with a
     * unique constraint rather than a lock, and a replayed start racing itself is caught by the primary
     * key on runs.id.
     */
    async startRun(companyId: string, driverId: string, cmd: StartRun): Promise<CreateOutcome> {
      const roster = await resolveRoster(db, companyId, cmd.route_id)
      if (!roster) reject('route not found')

      return db.transaction(async (tx) => {
        const repo = collectionRepository(tx)
        if (await repo.findRun(companyId, cmd.id)) return { created: false }
        await repo.insertRun({
          id: cmd.id,
          companyId,
          routeId: cmd.route_id,
          routeVersionId: roster.routeVersionId,
          driverId,
          collectionDate: cmd.collection_date,
        })
        await repo.insertSnapshot(
          roster.producers.map((producer) => ({
            runId: cmd.id,
            producerId: producer.producer_id,
            producerName: producer.name,
            localityId: producer.locality_id,
            localityName: producer.locality_name,
          })),
        )
        return { created: true }
      })
    },

    /** One immutable measurement for a producer OF THE SNAPSHOT. To correct, the driver records again. */
    recordEntry(
      companyId: string,
      authorId: string,
      runId: string,
      cmd: RecordEntry,
    ): Promise<CreateOutcome> {
      return withRun(companyId, runId, async (repo, run) => {
        if (await isReplayOf(repo, companyId, runId, cmd.id)) return { created: false }
        // The frozen roster only — NOT `active`: a producer deactivated mid-run was still visited, and
        // the milk in the tank is not undone by a catalog edit (contrast `resolveLooseEntry`).
        if (!(await repo.snapshotHas(runId, cmd.producer_id))) {
          reject('producer not in run snapshot')
        }
        await repo.insertEvent({
          id: cmd.id,
          companyId,
          runId,
          producerId: cmd.producer_id,
          collectionDate: run.collectionDate,
          liters: cmd.liters,
          origin: 'driver',
          authorId,
          // Accepted-with-flag rather than refused: the server cannot tell an app that ignored the
          // finalisation from an event captured before it that only arrived now (F6).
          lateEntry: run.status === 'finalized',
          occurredAt: occurredAtOf(cmd.occurred_at),
        })
        return { created: true }
      })
    },

    /** A collection outside the snapshot: no producer, more than zero, out of every total (F4/C6). */
    recordLooseEntry(
      companyId: string,
      authorId: string,
      runId: string,
      cmd: RecordLooseEntry,
    ): Promise<CreateOutcome> {
      return withRun(companyId, runId, async (repo, run) => {
        if (await isReplayOf(repo, companyId, runId, cmd.id)) return { created: false }
        if (cmd.locality_id && !(await repo.localityExists(companyId, cmd.locality_id))) {
          reject('locality not found')
        }
        await repo.insertEvent({
          id: cmd.id,
          companyId,
          runId,
          producerId: null,
          collectionDate: run.collectionDate,
          liters: cmd.liters,
          origin: 'driver',
          authorId,
          lateEntry: run.status === 'finalized',
          ...looseDetails(cmd),
          occurredAt: occurredAtOf(cmd.occurred_at),
        })
        return { created: true }
      })
    },

    /**
     * The admin's correction: a NEW origin=admin event that supersedes the entry, in the same run and
     * for the same producer and day. `liters: 0` IS the delete (#22). Correcting an already-superseded
     * event is refused — two current values for one producer is exactly the ambiguity the chain exists
     * to prevent (C3).
     */
    correctEntry(
      companyId: string,
      authorId: string,
      entryId: string,
      cmd: CorrectEntry,
    ): Promise<CreateOutcome> {
      return withEntry(companyId, entryId, async (repo, entry) => {
        if (entry.producerId === null) reject('entry is not a producer collection')
        if (await repo.findEvent(companyId, cmd.id)) return { created: false }
        // A conflict resolution has a producer but NO run, so it slips past the check above. Correcting
        // one has to be refused BEFORE the insert: the write would otherwise commit and the HTTP layer,
        // finding no run to answer with, would report the whole thing as `entry not found` — a
        // successful write reported as a missing resource. To change that value, resolve the pair again.
        if (entry.runId === null) reject('entry is not a run measurement')
        if (await repo.isSuperseded(companyId, entryId)) reject('entry already superseded')
        await repo.insertEvent({
          id: cmd.id,
          companyId,
          runId: entry.runId,
          producerId: entry.producerId,
          collectionDate: entry.collectionDate,
          liters: cmd.liters,
          origin: 'admin',
          authorId,
          supersedesIds: [entryId],
          occurredAt: new Date(),
        })
        return { created: true }
      })
    },

    /**
     * The dairy's decision on a conflict (F9). It supersedes EVERY current value of the pair at once —
     * which is why `supersedes_ids` is a list — and belongs to NO run: a typed value is nobody's
     * measurement, and hosting it in one of the conflicting runs would be arbitrary. Closing every
     * value is what makes the decision STICK: one value stands for the pair afterwards, and asking
     * again finds nothing to decide.
     *
     * When a measurement wins, its litres are read from the ROW, never from the payload: the client
     * chooses WHICH value, never WHAT value.
     */
    resolveConflict(
      companyId: string,
      authorId: string,
      cmd: ResolveConflict,
    ): Promise<CreateOutcome> {
      return db.transaction(async (tx) => {
        const repo = collectionRepository(tx)
        if (await repo.findEvent(companyId, cmd.id)) return { created: false }

        // Two different questions, two different sets. The PARTS decide whether there is a conflict at
        // all and which value the dairy may choose — a run speaks with one voice. Every current VALUE
        // is what the decision has to close: a run may hold more than one current event (`recordEntry`
        // asks only the snapshot and idempotency), and leaving the earlier one standing would put its
        // run straight back into the count — the pair would re-open with nobody touching it.
        const values = await repo.currentValues(companyId, cmd.producer_id, cmd.collection_date)
        const parts = currentParts(values)
        if (parts.length < 2) reject('no conflict for this producer and date')

        let liters = cmd.liters
        if (cmd.source_entry_id !== undefined) {
          const source = parts.find((row) => row.id === cmd.source_entry_id)
          if (!source) reject('source entry is not part of this conflict')
          liters = source.liters
        }
        // Unreachable through the contract (the refine guarantees one of the two), but the type is
        // optional and a service must never write an undefined litre count.
        if (liters === undefined) reject('validation failed', 'no litres to record')

        await repo.insertEvent({
          id: cmd.id,
          companyId,
          runId: null,
          producerId: cmd.producer_id,
          collectionDate: cmd.collection_date,
          liters,
          origin: 'admin',
          authorId,
          supersedesIds: values.map((row) => row.id),
          occurredAt: new Date(),
        })
        return { created: true }
      })
    },

    /**
     * The admin's decision on a loose collection (F10). Both branches APPEND: `link` re-states the same
     * litres against a producer, `discard` states a zero. The original stays readable either way (#22),
     * and the queue stops showing it because it is now superseded.
     */
    resolveLooseEntry(
      companyId: string,
      authorId: string,
      entryId: string,
      cmd: ResolveLooseEntry,
    ): Promise<CreateOutcome> {
      return withEntry(companyId, entryId, async (repo, entry) => {
        if (entry.producerId !== null) reject('entry is not a loose collection')
        if (await repo.findEvent(companyId, cmd.id)) return { created: false }
        if (await repo.isSuperseded(companyId, entryId)) reject('entry already superseded')
        if (cmd.action === 'link') await assertLinkable(repo, companyId, entry, cmd.producer_id)
        await repo.insertEvent({
          id: cmd.id,
          companyId,
          runId: entry.runId,
          collectionDate: entry.collectionDate,
          ...looseDecision(cmd, entry),
          origin: 'admin',
          authorId,
          supersedesIds: [entryId],
          occurredAt: new Date(),
        })
        return { created: true }
      })
    },

    /** Hard for the driver, never for the admin (§3.1). Already finalized = nothing to do. */
    finalizeRun(companyId: string, runId: string): Promise<void> {
      return withRun(companyId, runId, async (repo, run) => {
        if (run.status === 'finalized') return
        await repo.markFinalized(companyId, runId, new Date())
      })
    },

    /**
     * Re-enables the driver's entry (#21). `finalized_at` is deliberately KEPT: that the run was once
     * closed is history, and the panel needs "reaberta" to mean something.
     */
    reopenRun(companyId: string, runId: string): Promise<void> {
      return withRun(companyId, runId, async (repo, run) => {
        if (run.status === 'in_progress') return
        await repo.markReopened(companyId, runId, new Date())
      })
    },

    /** The optional delivery at the dairy — idempotent by value, and never a precondition (F14). */
    setDelivery(companyId: string, runId: string, body: SetRunDelivery): Promise<void> {
      return withRun(companyId, runId, (repo) =>
        repo.setDelivery(companyId, runId, body.delivered ? new Date() : null),
      )
    },
  }
}

export type CollectionService = ReturnType<typeof createCollectionService>
