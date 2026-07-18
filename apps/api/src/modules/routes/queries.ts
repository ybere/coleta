import type {
  RouteChangelogItem,
  RouteChangelogResult,
  RouteEditorQuery,
  RouteEditorResult,
  RouteModelResult,
  RouteRosterQuery,
  RouteRosterResult,
  RoutesListParams,
  RoutesListResult,
} from '@coleta/contracts'
import { weekday } from '@coleta/contracts'
import { diffVersions } from '@coleta/core'
import { and, asc, count, desc, eq, gt, inArray, lt, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Db } from '../catalog/repository'
import { localities, localityVersions, producers } from '../catalog/schema'
import { memberships, users } from '../identity/schema'
import { activeDriverMembershipWhere } from './repository'
import { routeQualityTests, routes, routeVersions } from './schema'

/** Keyset page size when the caller omits `limit`. The contract schema already caps `limit` at 200. */
const DEFAULT_LIMIT = 20

/** Server-side changelog params — the contract's `routeChangelogQuery` shape (route_id + cursor pair). */
interface RouteChangelogParams {
  route_id: string
  cursor?: string
  limit?: number
}

/** The stored quality rows in contract shape, shared by `editor` and `model`. */
const qualityTestsOf = (db: Db, routeId: string) =>
  db
    .select({
      type: routeQualityTests.type,
      enabled: routeQualityTests.enabled,
      evidence: routeQualityTests.evidence,
    })
    .from(routeQualityTests)
    .where(eq(routeQualityTests.routeId, routeId))

/**
 * Active-producer counts per locality, for the given locality ids of ONE tenant. The producers join
 * is tenant-scoped in SQL (not only via the domain guard), mirroring `listLocalities include_count`.
 */
async function activeProducerCounts(
  db: Db,
  companyId: string,
  localityIds: string[],
): Promise<Map<string, number>> {
  if (localityIds.length === 0) return new Map()
  const rows = await db
    .select({ localityId: producers.localityId, value: count() })
    .from(producers)
    .where(
      and(
        eq(producers.companyId, companyId),
        eq(producers.active, true),
        inArray(producers.localityId, localityIds),
      ),
    )
    .groupBy(producers.localityId)
  return new Map(rows.map((r) => [r.localityId, r.value]))
}

/**
 * Routes read side — a tenant-scoped query factory mirroring `catalogQueries`. Every method filters
 * by `companyId` and returns the contract DTOs verbatim; `editor`/`model`/`changelog`/`roster` return
 * `null` for an unknown or foreign route id (the HTTP layer maps that to 404).
 */
export function routesQueries(db: Db) {
  /** The route row joined to its CURRENT version's locality ids (LEFT JOIN — nullable-safe). */
  const routeWithComposition = (companyId: string, routeId: string) =>
    db
      .select({
        id: routes.id,
        name: routes.name,
        weekday: routes.weekday,
        driverId: routes.driverId,
        substituteDriverId: routes.substituteDriverId,
        localityIds: routeVersions.localityIds,
      })
      .from(routes)
      .leftJoin(routeVersions, eq(routeVersions.id, routes.currentVersionId))
      .where(and(eq(routes.id, routeId), eq(routes.companyId, companyId)))
      .limit(1)

  return {
    /**
     * Page of route summaries, keyset by `id` ASC (UUIDv7 ⇒ creation order). Counters ride sideways:
     * `producers_count` comes from ONE grouped query over the page's locality ids and is summed per
     * route in JS; `quality_active` from one enabled-tests query over the page's route ids.
     * `active_total` is the company total WITHOUT filters — the "X rotas ativas" badge, not the
     * filtered count and not pagination metadata.
     */
    async list(companyId: string, query: RoutesListParams): Promise<RoutesListResult> {
      const limit = query.limit ?? DEFAULT_LIMIT
      const pageWhere: (SQL | undefined)[] = [eq(routes.companyId, companyId)]
      if (query.weekday) pageWhere.push(eq(routes.weekday, query.weekday))
      if (query.driver_id) pageWhere.push(eq(routes.driverId, query.driver_id))
      if (query.cursor) pageWhere.push(gt(routes.id, query.cursor))

      const rows = await db
        .select({
          routeId: routes.id,
          name: routes.name,
          weekday: routes.weekday,
          driverId: routes.driverId,
          driverName: users.name,
          localityIds: routeVersions.localityIds,
        })
        .from(routes)
        .innerJoin(users, eq(users.id, routes.driverId))
        .leftJoin(routeVersions, eq(routeVersions.id, routes.currentVersionId))
        .where(and(...pageWhere))
        .orderBy(asc(routes.id))
        .limit(limit)

      const pageRouteIds = rows.map((r) => r.routeId)
      const pageLocalityIds = [...new Set(rows.flatMap((r) => r.localityIds ?? []))]

      // The three counters are independent of each other and of the page rows — one round-trip.
      const [producersByLocality, enabledRows, totalRows] = await Promise.all([
        activeProducerCounts(db, companyId, pageLocalityIds),
        pageRouteIds.length > 0
          ? db
              .select({ routeId: routeQualityTests.routeId })
              .from(routeQualityTests)
              .where(
                and(
                  inArray(routeQualityTests.routeId, pageRouteIds),
                  eq(routeQualityTests.enabled, true),
                ),
              )
          : Promise.resolve([]),
        db.select({ value: count() }).from(routes).where(eq(routes.companyId, companyId)),
      ])
      const qualityActive = new Set(enabledRows.map((r) => r.routeId))

      const items = rows.map((r) => {
        const localityIds = r.localityIds ?? []
        return {
          route_id: r.routeId,
          name: r.name,
          weekday: r.weekday,
          driver: { id: r.driverId, name: r.driverName },
          localities_count: localityIds.length,
          producers_count: localityIds.reduce(
            (sum, id) => sum + (producersByLocality.get(id) ?? 0),
            0,
          ),
          quality_active: qualityActive.has(r.routeId),
        }
      })
      const lastId = rows.at(-1)?.routeId ?? null

      return {
        items,
        next_cursor: rows.length === limit ? lastId : null,
        active_total: totalRows[0]?.value ?? 0,
      }
    },

    /**
     * The editor's options universe — always; plus the `route` block when `route_id` is given and
     * belongs to the tenant. `null` ONLY when a `route_id` was given and is unknown/foreign.
     * `available_drivers` carry the USER id — the same id `routes.driverId` references.
     */
    async editor(companyId: string, query: RouteEditorQuery): Promise<RouteEditorResult | null> {
      let route: NonNullable<RouteEditorResult['route']> | undefined
      if (query.route_id) {
        const [row] = await routeWithComposition(companyId, query.route_id)
        if (!row) return null
        route = {
          route_id: row.id,
          name: row.name,
          weekday: row.weekday,
          driver_id: row.driverId,
          substitute_driver_id: row.substituteDriverId,
          locality_ids: row.localityIds ?? [],
          quality: { tests: await qualityTestsOf(db, row.id) },
        }
      }

      const [availableDrivers, localityRows] = await Promise.all([
        db
          .select({ id: users.id, name: users.name })
          .from(memberships)
          .innerJoin(users, eq(users.id, memberships.userId))
          .where(activeDriverMembershipWhere(companyId))
          .orderBy(asc(users.name)),
        db
          .select({ id: localities.id, name: localities.name, producersCount: count(producers.id) })
          .from(localities)
          .leftJoin(
            producers,
            and(
              eq(producers.localityId, localities.id),
              eq(producers.companyId, companyId),
              eq(producers.active, true),
            ),
          )
          .where(and(eq(localities.companyId, companyId), eq(localities.active, true)))
          .groupBy(localities.id)
          .orderBy(asc(localities.id)),
      ])

      return {
        ...(route ? { route } : {}),
        weekday_options: [...weekday.options],
        available_drivers: availableDrivers,
        localities: localityRows.map((r) => ({
          id: r.id,
          name: r.name,
          producers_count: r.producersCount,
        })),
      }
    },

    /** The model card: route row + driver/substitute names + current localities + quality summary. */
    async model(companyId: string, routeId: string): Promise<RouteModelResult | null> {
      const substituteUsers = alias(users, 'substitute_users')
      const [row] = await db
        .select({
          name: routes.name,
          weekday: routes.weekday,
          driverId: routes.driverId,
          driverName: users.name,
          substituteId: substituteUsers.id,
          substituteName: substituteUsers.name,
          localityIds: routeVersions.localityIds,
        })
        .from(routes)
        .innerJoin(users, eq(users.id, routes.driverId))
        .leftJoin(substituteUsers, eq(substituteUsers.id, routes.substituteDriverId))
        .leftJoin(routeVersions, eq(routeVersions.id, routes.currentVersionId))
        .where(and(eq(routes.id, routeId), eq(routes.companyId, companyId)))
        .limit(1)
      if (!row) return null

      const localityIds = row.localityIds ?? []
      // Names, counts and the quality set are independent of each other — one round-trip.
      const [localityRows, producersByLocality, tests] = await Promise.all([
        localityIds.length > 0
          ? db
              .select({ id: localities.id, name: localities.name })
              .from(localities)
              .where(and(eq(localities.companyId, companyId), inArray(localities.id, localityIds)))
          : Promise.resolve([]),
        activeProducerCounts(db, companyId, localityIds),
        qualityTestsOf(db, routeId),
      ])
      const nameOf = new Map(localityRows.map((r) => [r.id, r.name]))

      return {
        name: row.name,
        weekday: row.weekday,
        driver: { id: row.driverId, name: row.driverName },
        ...(row.substituteId && row.substituteName
          ? { substitute_driver: { id: row.substituteId, name: row.substituteName } }
          : {}),
        // Composition order preserved — the version array is the source of truth, not the DB sort.
        localities: localityIds.map((id) => ({
          id,
          name: nameOf.get(id) ?? '',
          producers_count: producersByLocality.get(id) ?? 0,
        })),
        quality: { active: tests.some((t) => t.enabled), tests },
      }
    },

    /**
     * Structured changelog, newest version first. The page granularity is the VERSION: each page
     * version diffs against ITS predecessor — the next row in the desc list — so items per page vary
     * with the diff size. Cursor = plain stringified `versionNo` of the last page version; the next
     * page filters `versionNo < cursor`. Fetching `limit + 2` guarantees both the last page version's
     * predecessor (unless it is version 1 → init) and the "more pages remain" probe.
     */
    async changelog(
      companyId: string,
      query: RouteChangelogParams,
    ): Promise<RouteChangelogResult | null> {
      const found = await db
        .select({ id: routes.id })
        .from(routes)
        .where(and(eq(routes.id, query.route_id), eq(routes.companyId, companyId)))
        .limit(1)
      if (found.length === 0) return null

      const limit = query.limit ?? DEFAULT_LIMIT
      const where: (SQL | undefined)[] = [eq(routeVersions.routeId, query.route_id)]
      if (query.cursor) where.push(lt(routeVersions.versionNo, Number(query.cursor)))

      const versions = await db
        .select({
          versionNo: routeVersions.versionNo,
          localityIds: routeVersions.localityIds,
          createdAt: routeVersions.createdAt,
        })
        .from(routeVersions)
        .where(and(...where))
        .orderBy(desc(routeVersions.versionNo))
        .limit(limit + 2)

      const page = versions.slice(0, limit)
      const entries = page.map((version, i) => ({
        version,
        diff: diffVersions(versions[i + 1]?.localityIds ?? null, version.localityIds),
      }))

      // One name-resolution query for every locality the diffs reference. Localities are never
      // hard-deleted, so a missing name cannot happen; the ?? '' only satisfies the type.
      const referencedIds = [
        ...new Set(
          entries.flatMap((e) => e.diff.flatMap((d) => (d.localityId ? [d.localityId] : []))),
        ),
      ]
      const nameRows =
        referencedIds.length > 0
          ? await db
              .select({ id: localities.id, name: localities.name })
              .from(localities)
              .where(
                and(eq(localities.companyId, companyId), inArray(localities.id, referencedIds)),
              )
          : []
      const nameOf = new Map(nameRows.map((r) => [r.id, r.name]))

      const items: RouteChangelogItem[] = entries.flatMap((e) =>
        e.diff.map((d) => ({
          type: d.type,
          ...(d.localityId ? { locality_name: nameOf.get(d.localityId) ?? '' } : {}),
          date: e.version.createdAt.toISOString(),
        })),
      )

      const lastPage = page.at(-1)
      return {
        items,
        // A row past the page means at least one version remains BELOW the last page version.
        next_cursor: versions.length > limit && lastPage ? String(lastPage.versionNo) : null,
      }
    },

    /**
     * The snapshot source for Coleta: route's CURRENT locality ids → those localities' CURRENT
     * versions' member producers, named via their locality. `query.date` is deliberately unused —
     * resolution always reads the current composition (contract spec decision 4); a started run
     * reads its own frozen snapshot instead. `active` is echoed from the row (true by construction:
     * locality versions only ever contain active producers).
     */
    async roster(companyId: string, query: RouteRosterQuery): Promise<RouteRosterResult | null> {
      const [row] = await routeWithComposition(companyId, query.route_id)
      if (!row) return null
      const localityIds = row.localityIds ?? []
      if (localityIds.length === 0) return { producers: [] }

      const memberRows = await db
        .select({ memberIds: localityVersions.memberIds })
        .from(localities)
        .innerJoin(localityVersions, eq(localityVersions.id, localities.currentVersionId))
        .where(and(eq(localities.companyId, companyId), inArray(localities.id, localityIds)))
      const memberIds = [...new Set(memberRows.flatMap((r) => r.memberIds))]
      if (memberIds.length === 0) return { producers: [] }

      const producerRows = await db
        .select({
          producer_id: producers.id,
          name: producers.name,
          locality_id: localities.id,
          locality_name: localities.name,
          active: producers.active,
        })
        .from(producers)
        .innerJoin(localities, eq(localities.id, producers.localityId))
        .where(and(eq(producers.companyId, companyId), inArray(producers.id, memberIds)))
        .orderBy(asc(producers.id))

      return { producers: producerRows }
    },
  }
}

export type RoutesQueries = ReturnType<typeof routesQueries>
