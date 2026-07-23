import type { MediaAsset, MediaAssetsQuery, MediaAssetsResult } from '@coleta/contracts'
import { and, asc, eq, gt, ilike, type SQL } from 'drizzle-orm'
import type { Db } from './repository'
import type { MediaAsset as MediaAssetRow } from './schema'
import { mediaAssets } from './schema'

/** Keyset page size when the caller omits `limit`. The schema already caps `limit` at 200. */
const DEFAULT_LIMIT = 20

/**
 * Maps a row to the read DTO. `null` columns become `undefined` (absent), and `uploaded_at` is an ISO
 * STRING: a response schema is ENCODED, so the Date must be serialised HERE, never in the schema via a
 * `.transform()` that would have no inverse (ADR-0008).
 */
function toDto(row: MediaAssetRow): MediaAsset {
  return {
    media_id: row.id,
    type: row.type,
    status: row.status,
    name: row.name ?? undefined,
    content_type: row.contentType ?? undefined,
    size: row.size ?? undefined,
    uploaded_at: row.uploadedAt?.toISOString() ?? undefined,
  }
}

/**
 * Media read side — a tenant-scoped query factory kept SEPARATE from the write `mediaRepository`. Every
 * method filters by `companyId` and returns the contract DTOs verbatim. Pagination is keyset by `id` ASC
 * (UUIDv7 ⇒ creation order); `next_cursor` is the last id of a FULL page (convention 6, no `total`).
 */
export function mediaQueries(db: Db) {
  return {
    async getAsset(companyId: string, id: string): Promise<MediaAsset | undefined> {
      const rows = await db
        .select()
        .from(mediaAssets)
        .where(and(eq(mediaAssets.id, id), eq(mediaAssets.companyId, companyId)))
        .limit(1)
      const row = rows[0]
      return row ? toDto(row) : undefined
    },

    /** Page of assets. Filters: tenant, `type`, and `search` (case-insensitive on the curated name). */
    async listAssets(companyId: string, query: MediaAssetsQuery): Promise<MediaAssetsResult> {
      const limit = query.limit ?? DEFAULT_LIMIT
      const where: (SQL | undefined)[] = [eq(mediaAssets.companyId, companyId)]
      if (query.type) where.push(eq(mediaAssets.type, query.type))
      if (query.search) where.push(ilike(mediaAssets.name, `%${query.search}%`))
      if (query.cursor) where.push(gt(mediaAssets.id, query.cursor))

      const rows = await db
        .select()
        .from(mediaAssets)
        .where(and(...where))
        .orderBy(asc(mediaAssets.id))
        .limit(limit)

      // A short page is the last page: only a FULL page can have more behind it.
      const next_cursor = rows.length === limit ? (rows[rows.length - 1]?.id ?? null) : null
      return { items: rows.map(toDto), next_cursor }
    },
  }
}

export type MediaQueries = ReturnType<typeof mediaQueries>
