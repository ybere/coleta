import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { mediaStatusEnum, timestamps } from '../../db/columns'
import { companyRef } from '../identity/schema'

/** Matches @coleta/contracts `mediaType` exactly: the kind of binary a library item holds. */
export const mediaTypeEnum = pgEnum('media_type', ['photo', 'audio', 'video'])

/**
 * media — the company's curated media LIBRARY. One row per item owned by a company (tenant); the
 * Biblioteca is the subset that has been given a `name`.
 *
 * The row embeds a file reference the same way any other row does: a STORED `key` plus a `status`
 * (`mediaStatusEnum`, shared with `users.photo_status`). The key is minted by the storage service at
 * upload time — it is NOT derived from `company_id`/`id`, so nothing has to agree on a derivation rule.
 * `content_type`, `size` and `uploaded_at` are NULL until the upload is verified at completion.
 */
export const media = pgTable(
  'media',
  {
    id: uuid('id').primaryKey(),
    companyId: companyRef(),
    type: mediaTypeEnum('type').notNull(),
    status: mediaStatusEnum('status').notNull().default('pending'),
    /** The server-minted storage key. NULL until an upload lane is opened for this item. */
    key: text('key'),
    name: text('name'),
    contentType: text('content_type'),
    size: integer('size'),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('media_company_id_idx').on(t.companyId)],
)

export type Media = typeof media.$inferSelect
export type NewMedia = typeof media.$inferInsert
