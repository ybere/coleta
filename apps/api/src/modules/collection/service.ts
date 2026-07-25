import type { RecordEntry, RecordLooseEntry, SetRunDelivery, StartRun } from '@coleta/contracts'
import { reject } from '../../lib/domain-error'
import type { Db } from '../catalog/repository'
import type { CreateOutcome } from '../catalog/service'
import { resolveRoster } from '../routes/roster'
import type { CollectionRepository } from './repository'
import { collectionRepository } from './repository'
import type { Run } from './schema'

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
        if (await repo.findEvent(companyId, cmd.id)) return { created: false }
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
        if (await repo.findEvent(companyId, cmd.id)) return { created: false }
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
