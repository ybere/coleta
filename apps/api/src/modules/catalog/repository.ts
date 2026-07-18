import type { VersionIntent } from '@coleta/core'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { v7 as uuidv7 } from 'uuid'
import { routes, routeVersions } from '../routes/schema'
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
 * UUIDv7 (RFC 9562): 48-bit big-endian Unix-millis prefix + random tail. Monotonic-by-millisecond, so
 * freshly minted `locality_versions` ids sort in creation order. The command's own `id` is the
 * event/aggregate id, while each version row needs its own id minted here.
 */
export { uuidv7 }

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

    /**
     * Whether the locality appears in the CURRENT version of any route of this tenant — the archival
     * gate's data question. A locality present only in PAST versions is archivable: a version is a
     * historical snapshot, and rewriting history is exactly what versioning exists to prevent.
     */
    async localityReferencedByRoutes(companyId: string, localityId: string): Promise<boolean> {
      const rows = await exec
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
