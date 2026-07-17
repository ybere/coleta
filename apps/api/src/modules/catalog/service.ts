import type {
  CommandResult,
  CreateLocality,
  CreateProducer,
  DescribeLocality,
  DescribeProducer,
  MoveProducer,
  SetLocalityActive,
  SetProducerActive,
} from '@coleta/contracts'
import {
  applyCreateProducer,
  applyMoveProducer,
  applySetProducerActive,
  genesisVersion,
} from '@coleta/core'
import { and, eq, sql } from 'drizzle-orm'
import { routes, routeVersions } from '../routes/schema'
import type { Db, Transaction } from './repository'
import { catalogRepository, type LocalityAttrs, type ProducerAttrs } from './repository'

const accepted = (id: string): CommandResult => ({ status: 'accepted', id })
const duplicate = (id: string): CommandResult => ({ status: 'duplicate', id })
const rejected = (id: string, reason: string): CommandResult => ({ status: 'rejected', id, reason })

/** A locality is "in use by routes" when it appears in the CURRENT version of any of the tenant's routes. */
async function hasRoutesReferencing(
  tx: Transaction,
  companyId: string,
  localityId: string,
): Promise<boolean> {
  const rows = await tx
    .select({ id: routes.id })
    .from(routes)
    .innerJoin(routeVersions, eq(routes.currentVersionId, routeVersions.id))
    .where(
      and(
        eq(routes.companyId, companyId),
        sql`${localityId}::uuid = ANY(${routeVersions.localityIds})`,
      ),
    )
    .limit(1)
  return rows.length > 0
}

/** Strips undefined keys so describe-* commands patch only the fields the caller actually sent. */
function definedOnly<T extends Record<string, unknown>>(input: T): Partial<T> {
  const out: Partial<T> = {}
  for (const key of Object.keys(input) as (keyof T)[]) {
    if (input[key] !== undefined) out[key] = input[key]
  }
  return out
}

/**
 * Catalog write side. Each command executes inside ONE `db.transaction`: it loads current tenant state,
 * delegates ALL composition math to `@coleta/core`, and persists the returned `VersionIntent[]` in the
 * same txn. The tenant (`companyId`) always comes from the caller, never from the command payload. A
 * command is a single intent — multi-effect "Save" is orchestrated by the web layer issuing several
 * commands, not here.
 */
export function createCatalogService(db: Db) {
  return {
    /** Insert the locality and its genesis version (v1, empty composition). Duplicate id → duplicate. */
    createLocality(companyId: string, cmd: CreateLocality): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        if (await repo.findLocality(companyId, cmd.id)) return duplicate(cmd.id)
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
        return accepted(cmd.id)
      })
    },

    /** Update attributes only — never versions. `id` IS the locality id. Not found → rejected. */
    describeLocality(companyId: string, cmd: DescribeLocality): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const attrs: LocalityAttrs = definedOnly({
          name: cmd.name,
          address: cmd.address,
          lat: cmd.lat,
          lng: cmd.lng,
        })
        const updated = await repo.updateLocalityAttrs(companyId, cmd.id, attrs)
        return updated ? accepted(cmd.id) : rejected(cmd.id, 'locality not found')
      })
    },

    /**
     * Archiving (active=false) is hard-rejected while the locality has any active producer or is
     * referenced by a route. Activating is always allowed. The toggle itself emits no composition version.
     */
    setLocalityActive(companyId: string, cmd: SetLocalityActive): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const locality = await repo.findLocality(companyId, cmd.locality_id)
        if (!locality) return rejected(cmd.id, 'locality not found')
        if (!cmd.active) {
          const activeMembers = await repo.activeMemberIds(companyId, cmd.locality_id)
          if (activeMembers.length > 0) return rejected(cmd.id, 'locality has active producers')
          if (await hasRoutesReferencing(tx, companyId, cmd.locality_id)) {
            return rejected(cmd.id, 'locality is referenced by routes')
          }
        }
        await repo.setLocalityActiveFlag(companyId, cmd.locality_id, cmd.active)
        return accepted(cmd.id)
      })
    },

    /**
     * Insert the producer into the tenant's destination locality, then persist any version core emits
     * (an active producer grows the composition; an inactive one doesn't). Duplicate id → duplicate;
     * unknown destination → rejected.
     */
    createProducer(companyId: string, cmd: CreateProducer): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        if (await repo.findProducer(companyId, cmd.id)) return duplicate(cmd.id)
        const destination = await repo.findLocality(companyId, cmd.locality_id)
        if (!destination) return rejected(cmd.id, 'destination locality not found')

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
        return accepted(cmd.id)
      })
    },

    /** Update attributes only — never versions. `id` IS the producer id. Not found → rejected. */
    describeProducer(companyId: string, cmd: DescribeProducer): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const attrs: ProducerAttrs = definedOnly({ name: cmd.name, phone: cmd.phone })
        const updated = await repo.updateProducerAttrs(companyId, cmd.id, attrs)
        return updated ? accepted(cmd.id) : rejected(cmd.id, 'producer not found')
      })
    },

    /**
     * Relocate the producer (origin derived from its current locality). When active, persists BOTH intents
     * (origin move-out, destination move-in) atomically. `to == current` or unknown destination → rejected.
     */
    moveProducer(companyId: string, cmd: MoveProducer): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const producer = await repo.findProducer(companyId, cmd.producer_id)
        if (!producer) return rejected(cmd.id, 'producer not found')
        if (producer.localityId === cmd.to_locality_id) {
          return rejected(cmd.id, 'producer already in destination locality')
        }
        const destination = await repo.findLocality(companyId, cmd.to_locality_id)
        if (!destination) return rejected(cmd.id, 'destination locality not found')

        const origin = producer.localityId
        const originMembers = await repo.activeMemberIds(companyId, origin)
        const destinationMembers = await repo.activeMemberIds(companyId, cmd.to_locality_id)
        await repo.relocateProducer(companyId, cmd.producer_id, cmd.to_locality_id)
        const intents = applyMoveProducer({
          origin: { localityId: origin, memberIds: originMembers },
          destination: { localityId: cmd.to_locality_id, memberIds: destinationMembers },
          producerId: cmd.producer_id,
          active: producer.active,
        })
        for (const intent of intents) await repo.appendVersion(companyId, intent)
        return accepted(cmd.id)
      })
    },

    /**
     * Toggle the producer's active flag and persist the single version core emits when the effective
     * composition changes. Setting the same value is a no-op (no version) but still accepted.
     */
    setProducerActive(companyId: string, cmd: SetProducerActive): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = catalogRepository(tx)
        const producer = await repo.findProducer(companyId, cmd.producer_id)
        if (!producer) return rejected(cmd.id, 'producer not found')

        const memberIds = await repo.activeMemberIds(companyId, producer.localityId)
        await repo.setProducerActiveFlag(companyId, cmd.producer_id, cmd.active)
        const intents = applySetProducerActive({
          locality: { localityId: producer.localityId, memberIds },
          producerId: cmd.producer_id,
          active: cmd.active,
          currentlyActive: producer.active,
        })
        for (const intent of intents) await repo.appendVersion(companyId, intent)
        return accepted(cmd.id)
      })
    },
  }
}

export type CatalogService = ReturnType<typeof createCatalogService>
