import type {
  CreateLocality,
  CreateProducer,
  PatchLocality,
  PatchProducer,
  SetActive,
  SetProducerLocality,
} from '@coleta/contracts'
import {
  applyCreateProducer,
  applyMoveProducer,
  applySetProducerActive,
  genesisVersion,
} from '@coleta/core'
import { definedOnly } from '../../lib/defined-only'
import { reject } from '../../lib/domain-error'
import type { Db } from './repository'
import { catalogRepository, type LocalityAttrs, type ProducerAttrs } from './repository'

/**
 * What a POST answers with: `created: false` means the id already existed, so the route replies 200
 * with the existing resource instead of 201. That is what keeps a retried create idempotent — the
 * offline outbox re-sends the same client-generated id and gets a success, not a conflict (ADR-0008).
 */
export interface CreateOutcome {
  created: boolean
}

/**
 * Catalog write side. Each command executes inside ONE `db.transaction`: it loads current tenant state,
 * delegates ALL composition math to `@coleta/core`, and persists the returned `VersionIntent[]` in the
 * same txn. The tenant (`companyId`) always comes from the caller, never from the URL or body.
 *
 * Domain refusals are THROWN (`reject`) and become RFC 9457 responses; the versioning sub-resources
 * stay single-intent, so a multi-field Save is still a small ordered set of requests from the client.
 */
export function createCatalogService(db: Db) {
  return {
    /** Insert the locality and its genesis version (v1, empty composition). A known id is not created again. */
    createLocality(companyId: string, cmd: CreateLocality): Promise<CreateOutcome> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        if (await repo.findLocality(companyId, cmd.id)) return { created: false }
        await repo.insertLocality({
          id: cmd.id,
          companyId,
          name: cmd.name,
          address: cmd.address ?? null,
          lat: cmd.lat ?? null,
          lng: cmd.lng ?? null,
          active: true,
        })
        await repo.appendVersion(companyId, genesisVersion(cmd.id))
        return { created: true }
      })
    },

    /** Attributes only — never versions. */
    patchLocality(companyId: string, id: string, patch: PatchLocality): Promise<void> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const attrs: LocalityAttrs = definedOnly({
          name: patch.name,
          address: patch.address,
          lat: patch.lat,
          lng: patch.lng,
        })
        const updated = await repo.updateLocalityAttrs(companyId, id, attrs)
        if (!updated) reject('locality not found')
      })
    },

    /**
     * Archiving (active=false) is hard-rejected while the locality has any active producer or is
     * referenced by a route. Activating is always allowed. The toggle itself emits no composition version.
     */
    setLocalityActive(companyId: string, id: string, body: SetActive): Promise<void> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const locality = await repo.findLocality(companyId, id)
        if (!locality) reject('locality not found')
        if (!body.active) {
          const activeMembers = await repo.activeMemberIds(companyId, id)
          if (activeMembers.length > 0) reject('locality has active producers')
          if (await repo.localityReferencedByRoutes(companyId, id)) {
            reject('locality is referenced by routes')
          }
        }
        await repo.setLocalityActiveFlag(companyId, id, body.active)
      })
    },

    /**
     * Insert the producer into the tenant's destination locality, then persist any version core emits
     * (an active producer grows the composition; an inactive one doesn't). A known id is not created
     * again; an unknown destination is refused.
     */
    createProducer(companyId: string, cmd: CreateProducer): Promise<CreateOutcome> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        if (await repo.findProducer(companyId, cmd.id)) return { created: false }
        const destination = await repo.findLocality(companyId, cmd.locality_id)
        if (!destination) reject('destination locality not found')

        const memberIds = await repo.activeMemberIds(companyId, cmd.locality_id)
        await repo.insertProducer({
          id: cmd.id,
          companyId,
          name: cmd.name,
          phone: cmd.phone ?? null,
          localityId: cmd.locality_id,
          active: cmd.active,
        })
        const intents = applyCreateProducer({
          destination: { localityId: cmd.locality_id, memberIds },
          producerId: cmd.id,
          active: cmd.active,
        })
        for (const intent of intents) await repo.appendVersion(companyId, intent)
        return { created: true }
      })
    },

    /** Attributes only — never versions. */
    patchProducer(companyId: string, id: string, patch: PatchProducer): Promise<void> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const attrs: ProducerAttrs = definedOnly({ name: patch.name, phone: patch.phone })
        const updated = await repo.updateProducerAttrs(companyId, id, attrs)
        if (!updated) reject('producer not found')
      })
    },

    /**
     * Relocate the producer (origin derived from its current locality). When active, persists BOTH intents
     * (origin move-out, destination move-in) atomically.
     *
     * A PUT of the locality it is ALREADY in is a no-op, not a refusal: PUT states a desired end state,
     * and that state is already true. The old `move-producer` command rejected it, because a command
     * describes an event that cannot happen twice — the difference is the point of the verb change.
     */
    setProducerLocality(companyId: string, id: string, body: SetProducerLocality): Promise<void> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const producer = await repo.findProducer(companyId, id)
        if (!producer) reject('producer not found')
        if (producer.localityId === body.locality_id) return
        const destination = await repo.findLocality(companyId, body.locality_id)
        if (!destination) reject('destination locality not found')

        const origin = producer.localityId
        const originMembers = await repo.activeMemberIds(companyId, origin)
        const destinationMembers = await repo.activeMemberIds(companyId, body.locality_id)
        await repo.relocateProducer(companyId, id, body.locality_id)
        const intents = applyMoveProducer({
          origin: { localityId: origin, memberIds: originMembers },
          destination: { localityId: body.locality_id, memberIds: destinationMembers },
          producerId: id,
          active: producer.active,
        })
        for (const intent of intents) await repo.appendVersion(companyId, intent)
      })
    },

    /**
     * Toggle the producer's active flag and persist the single version core emits when the effective
     * composition changes. Setting the same value is a no-op (no version) but still succeeds.
     */
    setProducerActive(companyId: string, id: string, body: SetActive): Promise<void> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const producer = await repo.findProducer(companyId, id)
        if (!producer) reject('producer not found')

        const memberIds = await repo.activeMemberIds(companyId, producer.localityId)
        await repo.setProducerActiveFlag(companyId, id, body.active)
        const intents = applySetProducerActive({
          locality: { localityId: producer.localityId, memberIds },
          producerId: id,
          active: body.active,
          currentlyActive: producer.active,
        })
        for (const intent of intents) await repo.appendVersion(companyId, intent)
      })
    },
  }
}

export type CatalogService = ReturnType<typeof createCatalogService>
