import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, timestamps } from '../../db/columns'
import { localities, producers } from '../catalog/schema'
import { companyRef, users } from '../identity/schema'
import { routes, routeVersions } from '../routes/schema'

/** A reopened run is `in_progress` again (#21) — "reaberta" is `reopened_at`, not a third status. */
export const runStatusEnum = pgEnum('run_status', ['in_progress', 'finalized'])

/** Stamped by the server from the command's action-role, never sent by a client (§origem e autoria). */
export const collectionOriginEnum = pgEnum('collection_origin', ['driver', 'admin'])

/**
 * runs — one collection run. Its identity is the UUID the client minted; the tuple
 * (company, route, date, driver) is DESCRIPTIVE and deliberately carries no unique index: a substitute
 * opening a second run for the same tuple is a conflict to resolve, not a write to refuse (C7).
 */
export const runs = pgTable(
  'runs',
  {
    id: uuid('id').primaryKey(),
    companyId: companyRef(),
    routeId: uuid('route_id')
      .notNull()
      .references(() => routes.id),
    /** Audit of WHICH composition was frozen. The snapshot table is the source of truth, not this. */
    routeVersionId: uuid('route_version_id').references(() => routeVersions.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => users.id),
    /** mode 'string': a calendar day has no timezone, and a Date here would shift it across one. */
    collectionDate: date('collection_date', { mode: 'string' }).notNull(),
    status: runStatusEnum('status').notNull().default('in_progress'),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }),
    /** Set when the admin reopens; kept after a re-finalisation, so the history of the fact survives. */
    reopenedAt: timestamp('reopened_at', { withTimezone: true }),
    /** The optional milk delivery at the dairy — never a precondition of anything (F14). */
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('runs_company_date_idx').on(t.companyId, t.collectionDate),
    index('runs_route_id_idx').on(t.routeId),
  ],
)

/**
 * run_snapshot_producers — the roster RESOLVED at start and frozen (§3.6/C7). The names are copied, not
 * joined: renaming a producer or recomposing a route must never rewrite a run that already happened.
 */
export const runSnapshotProducers = pgTable(
  'run_snapshot_producers',
  {
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id),
    producerId: uuid('producer_id')
      .notNull()
      .references(() => producers.id),
    producerName: text('producer_name').notNull(),
    localityId: uuid('locality_id')
      .notNull()
      .references(() => localities.id),
    localityName: text('locality_name').notNull(),
    createdAt,
  },
  (t) => [primaryKey({ columns: [t.runId, t.producerId] })],
)

/**
 * collection_events — the ledger. APPEND-ONLY: no row is ever updated or deleted. A correction, a
 * conflict resolution and a loose-collection decision are all new rows naming what they replace.
 */
export const collectionEvents = pgTable(
  'collection_events',
  {
    id: uuid('id').primaryKey(),
    companyId: companyRef(),
    /** Null ONLY for an admin conflict resolution: the dairy's value belongs to no run. */
    runId: uuid('run_id').references(() => runs.id),
    /** Null = a loose collection nobody has attributed yet (C6). */
    producerId: uuid('producer_id').references(() => producers.id),
    /** Denormalised from the run so a run-less resolution still has the day it decides. */
    collectionDate: date('collection_date', { mode: 'string' }).notNull(),
    liters: integer('liters').notNull(),
    origin: collectionOriginEnum('origin').notNull(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    /** [] = an original measurement · 1 = a correction · N = a conflict resolution. */
    supersedesIds: uuid('supersedes_ids').array().notNull().default(sql`'{}'::uuid[]`),
    /** Accepted-with-flag: it landed after the run was finalised (F6). */
    lateEntry: boolean('late_entry').notNull().default(false),
    note: text('note'),
    localityId: uuid('locality_id').references(() => localities.id),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    /** The CLIENT's clock — display only, never a tie-break (§ordenação). */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    /** received_at: the server's clock. */
    createdAt,
  },
  (t) => [
    index('collection_events_company_date_idx').on(t.companyId, t.collectionDate),
    index('collection_events_run_id_idx').on(t.runId),
    index('collection_events_producer_date_idx').on(t.producerId, t.collectionDate),
    /** The "is it superseded" probe is an array containment search — GIN is what makes it an index scan. */
    index('collection_events_supersedes_idx').using('gin', t.supersedesIds),
    check('collection_events_liters_nonnegative', sql`${t.liters} >= 0`),
  ],
)

export type Run = typeof runs.$inferSelect
export type NewRun = typeof runs.$inferInsert
export type RunSnapshotProducer = typeof runSnapshotProducers.$inferSelect
export type NewRunSnapshotProducer = typeof runSnapshotProducers.$inferInsert
export type CollectionEvent = typeof collectionEvents.$inferSelect
export type NewCollectionEvent = typeof collectionEvents.$inferInsert
