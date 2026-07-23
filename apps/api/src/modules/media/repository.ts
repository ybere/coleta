import type { MediaStatus } from '@coleta/contracts'
import { and, eq } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type { NewMediaAsset } from './schema'
import { mediaAssets } from './schema'

/** Drizzle handle over a schema-less postgres-js connection. Matches `drizzle(sql)` from `createDb`. */
export type Db = PostgresJsDatabase<Record<string, unknown>>

/**
 * The fields a lifecycle transition writes. Every media operation is single-row, so — unlike catalog's
 * multi-row version appends — the service does NOT wrap them in a transaction: the primary key on `id`
 * is the idempotency guard, and completion's storage HEAD stays OUTSIDE any open transaction.
 */
export interface AssetPatch {
  name?: string
  status?: MediaStatus
  contentType?: string
  size?: number
  uploadedAt?: Date
}

/**
 * Tenant-scoped media data access bound to `db`. Every method filters by `companyId`, so a cross-tenant
 * id simply matches no row — the same isolation catalog relies on.
 */
export function mediaRepository(db: Db) {
  return {
    async findAsset(companyId: string, id: string) {
      const rows = await db
        .select()
        .from(mediaAssets)
        .where(and(eq(mediaAssets.id, id), eq(mediaAssets.companyId, companyId)))
        .limit(1)
      return rows[0]
    },

    async insertAsset(values: NewMediaAsset) {
      await db.insert(mediaAssets).values(values)
    },

    /** Returns the number of rows updated, so the service can detect not-found within the tenant. */
    async updateAsset(companyId: string, id: string, patch: AssetPatch): Promise<number> {
      const rows = await db
        .update(mediaAssets)
        .set({ ...patch, updatedAt: new Date() })
        .where(and(eq(mediaAssets.id, id), eq(mediaAssets.companyId, companyId)))
        .returning({ id: mediaAssets.id })
      return rows.length
    },

    async deleteAsset(companyId: string, id: string): Promise<void> {
      await db
        .delete(mediaAssets)
        .where(and(eq(mediaAssets.id, id), eq(mediaAssets.companyId, companyId)))
    },
  }
}
