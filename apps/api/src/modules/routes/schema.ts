import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, timestamps } from '../../db/columns'
import { companyRef, users } from '../identity/schema'

/** Matches the @coleta/contracts `weekday` enum exactly. */
export const routeWeekdayEnum = pgEnum('route_weekday', [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
])

/** 'init' = the implicit first version minted by routes/create; 'compose' = a compose-localities diff. */
export const routeVersionReasonEnum = pgEnum('route_version_reason', ['init', 'compose'])
export const routeQualityTestTypeEnum = pgEnum('route_quality_test_type', [
  'temperature',
  'alizarol',
  'ph',
])
export const routeQualityEvidenceEnum = pgEnum('route_quality_evidence', ['none', 'photo', 'video'])

/**
 * routes — one row per route MODEL (the stable design Coleta snapshots at run start).
 * weekday is descriptive (defines the driver's default routes for a day) — deliberately NOT unique.
 * current_version_id is the same circular-FK design as localities.current_version_id.
 */
export const routes = pgTable(
  'routes',
  {
    id: uuid('id').primaryKey(),
    companyId: companyRef(),
    name: text('name').notNull(),
    weekday: routeWeekdayEnum('weekday').notNull(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => users.id),
    substituteDriverId: uuid('substitute_driver_id').references(() => users.id),
    currentVersionId: uuid('current_version_id').references((): AnyPgColumn => routeVersions.id),
    ...timestamps,
  },
  (t) => [index('routes_company_id_idx').on(t.companyId)],
)

/** route_versions — append-only composition snapshots (locality ids), mirror of locality_versions. */
export const routeVersions = pgTable(
  'route_versions',
  {
    id: uuid('id').primaryKey(),
    routeId: uuid('route_id')
      .notNull()
      .references((): AnyPgColumn => routes.id),
    versionNo: integer('version_no').notNull(),
    /** UUIDs of the member localities composing this version snapshot. */
    localityIds: uuid('locality_ids').array().notNull(),
    reason: routeVersionReasonEnum('reason').notNull(),
    createdAt,
  },
  (t) => [
    index('route_versions_route_id_idx').on(t.routeId),
    unique('route_versions_route_id_version_no_uq').on(t.routeId, t.versionNo),
  ],
)

/** route_quality_tests — the per-route quality config; configure-quality replaces the whole set. */
export const routeQualityTests = pgTable(
  'route_quality_tests',
  {
    routeId: uuid('route_id')
      .notNull()
      .references(() => routes.id),
    type: routeQualityTestTypeEnum('type').notNull(),
    enabled: boolean('enabled').notNull(),
    evidence: routeQualityEvidenceEnum('evidence').notNull(),
  },
  (t) => [primaryKey({ columns: [t.routeId, t.type] })],
)

export type Route = typeof routes.$inferSelect
export type NewRoute = typeof routes.$inferInsert
export type RouteVersion = typeof routeVersions.$inferSelect
export type NewRouteVersion = typeof routeVersions.$inferInsert
export type RouteQualityTest = typeof routeQualityTests.$inferSelect
export type NewRouteQualityTest = typeof routeQualityTests.$inferInsert
