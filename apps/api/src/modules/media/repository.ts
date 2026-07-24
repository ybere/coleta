import type { MediaStatus } from '@coleta/contracts'
import { and, eq } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type { NewMedia } from './schema'
import { media } from './schema'

/** Drizzle handle over a schema-less postgres-js connection. Matches `drizzle(sql)` from `createDb`. */
export type Db = PostgresJsDatabase<Record<string, unknown>>

/**
 * The fields a lifecycle transition writes. Every media operation is single-row, so — unlike catalog's
 * multi-row version appends — the service does NOT wrap them in a transaction: the primary key on `id`
 * is the idempotency guard, and completion's storage HEAD stays OUTSIDE any open transaction.
 */
export interface MediaPatch {
  name?: string
  status?: MediaStatus
  /** The server-minted storage key, written when the upload lane is opened. */
  key?: string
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
    async findItem(companyId: string, id: string) {
      const rows = await db
        .select()
        .from(media)
        .where(and(eq(media.id, id), eq(media.companyId, companyId)))
        .limit(1)
      return rows[0]
    },

    async insertItem(values: NewMedia) {
      await db.insert(media).values(values)
    },

    /** Returns the number of rows updated, so the service can detect not-found within the tenant. */
    async updateItem(companyId: string, id: string, patch: MediaPatch): Promise<number> {
      const rows = await db
        .update(media)
        .set({ ...patch, updatedAt: new Date() })
        .where(and(eq(media.id, id), eq(media.companyId, companyId)))
        .returning({ id: media.id })
      return rows.length
    },

    async deleteItem(companyId: string, id: string): Promise<void> {
      await db.delete(media).where(and(eq(media.id, id), eq(media.companyId, companyId)))
    },
  }
}
