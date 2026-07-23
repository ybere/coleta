import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from '../../db/columns'
import { companyRef } from '../identity/schema'

/** Matches @coleta/contracts `mediaType` exactly: the kind of binary an asset holds. */
export const mediaTypeEnum = pgEnum('media_type', ['photo', 'audio', 'video'])

/**
 * Matches @coleta/contracts `mediaStatus`. The byte lifecycle, decoupled from the business command that
 * references the asset: `pending` → `uploading` → `available` | `failed`.
 */
export const mediaStatusEnum = pgEnum('media_status', [
  'pending',
  'uploading',
  'available',
  'failed',
])

/**
 * media_assets — one row per binary owned by a company (tenant). Transversal: referenced by Quality,
 * Routes and Profile via the asset id (`media_id`), never the other way around.
 *
 * The id is the CLIENT-generated UUIDv7 and IS the media id, which is what makes registration idempotent
 * under the offline outbox's retries. `name` is set only when the asset is curated into the Library.
 * `content_type`, `size` and `uploaded_at` are NULL until the upload is verified at completion. The
 * storage key is NOT stored — it is derived as `${company_id}/${id}` (see `storageKey` in port.ts), so
 * there is one rule and nothing to drift.
 */
export const mediaAssets = pgTable(
  'media_assets',
  {
    id: uuid('id').primaryKey(),
    companyId: companyRef(),
    type: mediaTypeEnum('type').notNull(),
    status: mediaStatusEnum('status').notNull().default('pending'),
    name: text('name'),
    contentType: text('content_type'),
    size: integer('size'),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('media_assets_company_id_idx').on(t.companyId)],
)

export type MediaAsset = typeof mediaAssets.$inferSelect
export type NewMediaAsset = typeof mediaAssets.$inferInsert
