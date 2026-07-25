import { boolean, pgEnum, text, timestamp } from 'drizzle-orm/pg-core'

/**
 * Reusable column builders (drizzle's documented spread/reuse pattern): every table that carries one
 * of these concepts declares it identically, and the identical declaration lives in exactly one place.
 * Column names are fixed here, so a rename is a schema migration by construction, never a drift.
 */

export const createdAt = timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** The audit pair every mutable row carries. Append-only tables use `createdAt` alone. */
export const timestamps = {
  createdAt,
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}

/** Soft delete: cuts access/visibility while preserving history. */
export const activeFlag = boolean('active').notNull().default(true)

/**
 * The lifecycle of a stored file's bytes. Matches @coleta/contracts `mediaStatus` exactly, and is shared
 * by every table that embeds a file reference — the media library and the users' profile photo.
 */
export const mediaStatusEnum = pgEnum('media_status', [
  'pending',
  'uploading',
  'available',
  'failed',
])

/**
 * A file reference embedded on a row: the STORED storage key plus its lifecycle status.
 *
 * There is NO shared File table — a status ALWAYS travels with a key, so the pair is declared together
 * here and spread into whichever row owns the file. The key is minted by the server (`mintUpload`) and
 * opaque; it is never derived from domain ids, which is what lets a cross-company row (a user's photo)
 * and a company-scoped row reference storage the same way.
 *
 * Both columns are nullable: null = this row references no file yet.
 * `...fileRef('photo')` → `photo_key` + `photo_status` (as `photoKey` / `photoStatus`).
 */
export const fileRef = <Prefix extends string>(prefix: Prefix) =>
  ({
    [`${prefix}Key`]: text(`${prefix}_key`),
    [`${prefix}Status`]: mediaStatusEnum(`${prefix}_status`),
  }) as Record<`${Prefix}Key`, ReturnType<typeof text>> &
    Record<`${Prefix}Status`, ReturnType<typeof mediaStatusEnum>>
