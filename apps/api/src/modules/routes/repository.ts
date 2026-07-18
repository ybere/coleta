import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import type { Transaction } from '../catalog/repository'
import { localities } from '../catalog/schema'
import { memberships } from '../identity/schema'
import type { NewRoute, RouteVersion } from './schema'
import { routeQualityTests, routes, routeVersions } from './schema'

/** Attributes patchable by routes/describe. `substituteDriverId: null` clears the substitute. */
export interface RouteAttrs {
  name?: string
  weekday?: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday'
  driverId?: string
  substituteDriverId?: string | null
}

interface QualityTestRow {
  type: 'temperature' | 'alizarol' | 'ph'
  enabled: boolean
  evidence: 'none' | 'photo' | 'video'
}

/**
 * The single definition of "a valid driver in this tenant": an ACTIVE membership carrying the
 * driver role. Shared by the write-side guard (isActiveDriver) and the editor's available_drivers
 * query, so the two can never disagree.
 */
export const activeDriverMembershipWhere = (companyId: string) =>
  and(
    eq(memberships.companyId, companyId),
    eq(memberships.active, true),
    sql`'driver'::role = ANY(${memberships.roles})`,
  )

/** Tenant-scoped Routes data access bound to a single executor (transaction). */
export function routesRepository(exec: Transaction) {
  return {
    async findRoute(companyId: string, id: string) {
      const rows = await exec
        .select()
        .from(routes)
        .where(and(eq(routes.id, id), eq(routes.companyId, companyId)))
        .limit(1)
      return rows[0]
    },

    async insertRoute(values: NewRoute) {
      await exec.insert(routes).values(values)
    },

    /** Patches the sent attributes. Not-found is the service's job (findRoute gates every describe). */
    async updateRouteAttrs(companyId: string, id: string, attrs: RouteAttrs) {
      await exec
        .update(routes)
        .set({ ...attrs, updatedAt: new Date() })
        .where(and(eq(routes.id, id), eq(routes.companyId, companyId)))
    },

    /** The member locality ids of the route's CURRENT version ([] before any version exists). */
    async currentLocalityIds(routeId: string): Promise<string[]> {
      const rows = await exec
        .select({ localityIds: routeVersions.localityIds })
        .from(routeVersions)
        .where(eq(routeVersions.routeId, routeId))
        .orderBy(desc(routeVersions.versionNo))
        .limit(1)
      return rows[0]?.localityIds ?? []
    },

    /** Mints the next version and repoints current_version_id — mirror of catalog appendVersion. */
    async appendRouteVersion(
      companyId: string,
      routeId: string,
      localityIds: string[],
      reason: 'init' | 'compose',
    ): Promise<RouteVersion> {
      const last = await exec
        .select({ versionNo: routeVersions.versionNo })
        .from(routeVersions)
        .where(eq(routeVersions.routeId, routeId))
        .orderBy(desc(routeVersions.versionNo))
        .limit(1)
      const versionNo = (last[0]?.versionNo ?? 0) + 1
      const id = uuidv7()
      const inserted = await exec
        .insert(routeVersions)
        .values({ id, routeId, versionNo, localityIds, reason })
        .returning()
      await exec
        .update(routes)
        .set({ currentVersionId: id, updatedAt: new Date() })
        .where(and(eq(routes.id, routeId), eq(routes.companyId, companyId)))
      const row = inserted[0]
      if (!row) throw new Error('failed to insert route version')
      return row
    },

    /** configure-quality semantics: the incoming set REPLACES whatever is stored. */
    async replaceQualityTests(routeId: string, tests: QualityTestRow[]) {
      await exec.delete(routeQualityTests).where(eq(routeQualityTests.routeId, routeId))
      if (tests.length > 0) {
        await exec.insert(routeQualityTests).values(tests.map((t) => ({ routeId, ...t })))
      }
    },

    /** Ids (of the given set) that exist ACTIVE in this tenant — create/compose validation. */
    async activeLocalityIds(companyId: string, ids: string[]): Promise<string[]> {
      if (ids.length === 0) return []
      const rows = await exec
        .select({ id: localities.id })
        .from(localities)
        .where(
          and(
            eq(localities.companyId, companyId),
            eq(localities.active, true),
            inArray(localities.id, ids),
          ),
        )
      return rows.map((r) => r.id)
    },

    /** Whether the user holds an ACTIVE membership carrying the driver role in this tenant. */
    async isActiveDriver(companyId: string, userId: string): Promise<boolean> {
      const rows = await exec
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(activeDriverMembershipWhere(companyId), eq(memberships.userId, userId)))
        .limit(1)
      return rows.length > 0
    },
  }
}
