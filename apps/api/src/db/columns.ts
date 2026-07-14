import { boolean, timestamp } from 'drizzle-orm/pg-core'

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
