import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { companies } from '../identity/schema'

/**
 * Enum matching @coleta/core VersionReason union exactly.
 * Values: 'genesis' | 'create-producer' | 'move-in' | 'move-out' | 'set-active'
 */
export const localityVersionReasonEnum = pgEnum('locality_version_reason', [
  'genesis',
  'create-producer',
  'move-in',
  'move-out',
  'set-active',
])

/**
 * localities — one row per physical collection point owned by a company (tenant).
 *
 * current_version_id creates a CIRCULAR FK with locality_versions.locality_id.
 * drizzle-kit resolves the cycle by emitting the FK as a separate ALTER TABLE
 * after both tables are created. The column is nullable (NULL only transiently
 * before the genesis version is committed).
 */
export const localities = pgTable(
  'localities',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    address: text('address'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    active: boolean('active').notNull().default(true),
    currentVersionId: uuid('current_version_id').references((): AnyPgColumn => localityVersions.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('localities_company_id_idx').on(t.companyId)],
)

/**
 * locality_versions — append-only composition snapshots.
 * One row per state change; locality_id FK to localities is non-negotiable.
 */
export const localityVersions = pgTable(
  'locality_versions',
  {
    id: uuid('id').primaryKey(),
    localityId: uuid('locality_id')
      .notNull()
      .references((): AnyPgColumn => localities.id),
    versionNo: integer('version_no').notNull(),
    /** UUIDs of the active producers composing this version snapshot */
    memberIds: uuid('member_ids').array().notNull(),
    reason: localityVersionReasonEnum('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('locality_versions_locality_id_idx').on(t.localityId),
    // Append-only invariant: one row per (locality, version_no). Converts a concurrent
    // max(version_no)+1 race into a safe failed transaction instead of silent duplication.
    unique('locality_versions_locality_id_version_no_uq').on(t.localityId, t.versionNo),
  ],
)

/**
 * producers — a farmer/supplier always belonging to exactly one locality.
 * locality_id FK to localities is non-negotiable.
 */
export const producers = pgTable(
  'producers',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    phone: text('phone'),
    localityId: uuid('locality_id')
      .notNull()
      .references(() => localities.id),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('producers_company_id_idx').on(t.companyId)],
)

export type Locality = typeof localities.$inferSelect
export type NewLocality = typeof localities.$inferInsert
export type LocalityVersion = typeof localityVersions.$inferSelect
export type NewLocalityVersion = typeof localityVersions.$inferInsert
export type Producer = typeof producers.$inferSelect
export type NewProducer = typeof producers.$inferInsert
