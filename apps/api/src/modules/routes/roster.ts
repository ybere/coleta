import { and, asc, eq, inArray } from 'drizzle-orm'
import type { Db } from '../catalog/repository'
import { localities, localityVersions, producers } from '../catalog/schema'
import { routes, routeVersions } from './schema'

export interface RosterProducer {
  producer_id: string
  name: string
  locality_id: string
  locality_name: string
  active: boolean
}

export interface ResolvedRoster {
  /** WHICH composition this came from — recorded on the run as audit, never read back for a value. */
  routeVersionId: string | null
  producers: RosterProducer[]
}

export interface RouteComposition {
  versionId: string | null
  localityIds: string[]
}

/**
 * What a route is composed of RIGHT NOW: its current version and that version's locality ids, read
 * tenant-scoped. `null` = unknown or foreign route; an empty list = a route with no version yet.
 * The model card and the roster both start here, so neither can drift from the other.
 */
export async function currentComposition(
  db: Db,
  companyId: string,
  routeId: string,
): Promise<RouteComposition | null> {
  const [row] = await db
    .select({ currentVersionId: routes.currentVersionId, localityIds: routeVersions.localityIds })
    .from(routes)
    .leftJoin(routeVersions, eq(routeVersions.id, routes.currentVersionId))
    .where(and(eq(routes.id, routeId), eq(routes.companyId, companyId)))
    .limit(1)
  if (!row) return null
  return { versionId: row.currentVersionId, localityIds: row.localityIds ?? [] }
}

/**
 * route → its CURRENT localities → those localities' CURRENT versions' member producers.
 *
 * The ONE definition of "who is on this route right now", shared by the admin's roster endpoint and by
 * the run that FREEZES it at start — so the two can never disagree. `null` = unknown or foreign route.
 */
export async function resolveRoster(
  db: Db,
  companyId: string,
  routeId: string,
): Promise<ResolvedRoster | null> {
  const composition = await currentComposition(db, companyId, routeId)
  if (!composition) return null

  const routeVersionId = composition.versionId
  const { localityIds } = composition
  if (localityIds.length === 0) return { routeVersionId, producers: [] }

  const memberRows = await db
    .select({ memberIds: localityVersions.memberIds })
    .from(localities)
    .innerJoin(localityVersions, eq(localityVersions.id, localities.currentVersionId))
    .where(and(eq(localities.companyId, companyId), inArray(localities.id, localityIds)))
  const memberIds = [...new Set(memberRows.flatMap((member) => member.memberIds))]
  if (memberIds.length === 0) return { routeVersionId, producers: [] }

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

  return { routeVersionId, producers: producerRows }
}
