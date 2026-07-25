import type { MediaStatus } from '@coleta/contracts'
import { and, eq } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type { Media, NewMedia } from './schema'
import { media } from './schema'

/** Drizzle handle over a schema-less postgres-js connection. Matches `drizzle(sql)` from `createDb`. */
export type Db = PostgresJsDatabase<Record<string, unknown>>

/**
 * The fields a lifecycle transition writes. Every media operation is single-row, so — unlike catalog's
 * multi-row version appends — the service does NOT wrap them in a transaction: the primary key on `id`
 * is the idempotency guard, and completion's storage HEAD stays OUTSIDE any open transaction.
 */
interface MediaPatch {
  name?: string
  status?: MediaStatus
  /** The server-minted storage key, written when the upload lane is opened. */
  key?: string
  contentType?: string
  size?: number
  uploadedAt?: Date
}

/**
 * The single tenant-scoped "one media row by id" lookup, shared by the write side (`mediaRepository`)
 * and the read side (`mediaQueries`). It lives HERE because `queries.ts` already depends on this module
 * for `Db`, so importing it there keeps the existing direction (read model → repository) instead of
 * inverting it or adding a third module both would have to know about.
 */
export async function findMediaRow(
  db: Db,
  companyId: string,
  id: string,
): Promise<Media | undefined> {
  const rows = await db
    .select()
    .from(media)
    .where(and(eq(media.id, id), eq(media.companyId, companyId)))
    .limit(1)
  return rows[0]
}

/**
 * Tenant-scoped media data access bound to `db`. Every method filters by `companyId`, so a cross-tenant
 * id simply matches no row — the same isolation catalog relies on.
 */
export function mediaRepository(db: Db) {
  return {
    findItem(companyId: string, id: string) {
      return findMediaRow(db, companyId, id)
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
