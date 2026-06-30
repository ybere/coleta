import { randomFillSync } from 'node:crypto'
import type { VersionIntent } from '@coleta/core'
import { and, asc, desc, eq } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type { LocalityVersion, NewLocality, NewProducer } from './schema'
import { localities, localityVersions, producers } from './schema'

/**
 * Drizzle handle over a schema-less postgres-js connection. Matches `drizzle(sql)` from `createDb`.
 */
export type Db = PostgresJsDatabase<Record<string, unknown>>

/**
 * The executor a repository binds to. The service always runs commands inside `db.transaction`, so the
 * repository is constructed against the transaction object — every read/write then shares one txn.
 */
export type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0]

/**
 * Minimal UUIDv7 generator (RFC 9562): 48-bit big-endian Unix-millis prefix + 74 random bits, with the
 * version (`7`) and variant (`10xx`) nibbles patched in. Monotonic-by-millisecond, so freshly minted
 * `locality_versions` ids sort in creation order. Kept local to avoid a runtime dependency; the command's
 * own `id` is the event/aggregate id, while each version row needs its own id minted here.
 */
export function uuidv7(): string {
  const bytes = new Uint8Array(16)
  randomFillSync(bytes)
  const ts = Date.now()
  const view = new DataView(bytes.buffer)
  view.setUint16(0, Math.floor(ts / 2 ** 32)) // high 16 bits of a 48-bit timestamp
  view.setUint32(2, ts >>> 0) // low 32 bits
  bytes[6] = (view.getUint8(6) & 0x0f) | 0x70 // version 7
  bytes[8] = (view.getUint8(8) & 0x3f) | 0x80 // variant 10xx
  const hex = Buffer.from(bytes).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Attributes patchable by the describe-* commands. Only defined keys are written. */
export interface LocalityAttrs {
  name?: string
  address?: string
  lat?: number
  lng?: number
}

export interface ProducerAttrs {
  name?: string
  phone?: string
}

/**
 * Tenant-scoped Catalog data access bound to a single executor (transaction). Every method that touches a
 * tenant-owned row filters by `companyId`; `locality_versions` is reached only via its tenant-owned
 * locality, so cross-tenant ids simply yield no rows.
 */
export function catalogRepository(exec: Transaction) {
  return {
    async findLocality(companyId: string, id: string) {
      const rows = await exec
        .select()
        .from(localities)
        .where(and(eq(localities.id, id), eq(localities.companyId, companyId)))
        .limit(1)
      return rows[0]
    },

    async insertLocality(values: NewLocality) {
      await exec.insert(localities).values(values)
    },

    /** Returns the number of rows updated, so the service can detect not-found within the tenant. */
    async updateLocalityAttrs(companyId: string, id: string, attrs: LocalityAttrs) {
      const rows = await exec
        .update(localities)
        .set({ ...attrs, updatedAt: new Date() })
        .where(and(eq(localities.id, id), eq(localities.companyId, companyId)))
        .returning({ id: localities.id })
      return rows.length
    },

    async setLocalityActiveFlag(companyId: string, id: string, active: boolean) {
      await exec
        .update(localities)
        .set({ active, updatedAt: new Date() })
        .where(and(eq(localities.id, id), eq(localities.companyId, companyId)))
    },

    async findProducer(companyId: string, id: string) {
      const rows = await exec
        .select()
        .from(producers)
        .where(and(eq(producers.id, id), eq(producers.companyId, companyId)))
        .limit(1)
      return rows[0]
    },

    async insertProducer(values: NewProducer) {
      await exec.insert(producers).values(values)
    },

    async updateProducerAttrs(companyId: string, id: string, attrs: ProducerAttrs) {
      const rows = await exec
        .update(producers)
        .set({ ...attrs, updatedAt: new Date() })
        .where(and(eq(producers.id, id), eq(producers.companyId, companyId)))
        .returning({ id: producers.id })
      return rows.length
    },

    async relocateProducer(companyId: string, id: string, toLocalityId: string) {
      await exec
        .update(producers)
        .set({ localityId: toLocalityId, updatedAt: new Date() })
        .where(and(eq(producers.id, id), eq(producers.companyId, companyId)))
    },

    async setProducerActiveFlag(companyId: string, id: string, active: boolean) {
      await exec
        .update(producers)
        .set({ active, updatedAt: new Date() })
        .where(and(eq(producers.id, id), eq(producers.companyId, companyId)))
    },

    /** Ids of the currently active producers in a locality — the effective composition fed to core. */
    async activeMemberIds(companyId: string, localityId: string): Promise<string[]> {
      const rows = await exec
        .select({ id: producers.id })
        .from(producers)
        .where(
          and(
            eq(producers.companyId, companyId),
            eq(producers.localityId, localityId),
            eq(producers.active, true),
          ),
        )
        .orderBy(asc(producers.id))
      return rows.map((r) => r.id)
    },

    /**
     * Persists one composition intent: mints a version id, assigns the next `version_no` for that locality
     * (computed inside the txn) and repoints the locality's `currentVersionId`.
     */
    async appendVersion(companyId: string, intent: VersionIntent): Promise<LocalityVersion> {
      const last = await exec
        .select({ versionNo: localityVersions.versionNo })
        .from(localityVersions)
        .where(eq(localityVersions.localityId, intent.localityId))
        .orderBy(desc(localityVersions.versionNo))
        .limit(1)
      const versionNo = (last[0]?.versionNo ?? 0) + 1
      const id = uuidv7()
      const inserted = await exec
        .insert(localityVersions)
        .values({
          id,
          localityId: intent.localityId,
          versionNo,
          memberIds: intent.memberIds,
          reason: intent.reason,
        })
        .returning()
      await exec
        .update(localities)
        .set({ currentVersionId: id, updatedAt: new Date() })
        .where(and(eq(localities.id, intent.localityId), eq(localities.companyId, companyId)))
      const row = inserted[0]
      if (!row) throw new Error('failed to insert locality version')
      return row
    },
  }
}

export type CatalogRepository = ReturnType<typeof catalogRepository>
