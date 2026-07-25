import type {
  CreateRoute,
  PatchRoute,
  SetRouteLocalities,
  SetRouteQuality,
} from '@coleta/contracts'
import { applyComposeLocalities } from '@coleta/core'
import { definedOnly } from '../../lib/defined-only'
import { reject } from '../../lib/domain-error'
import type { Db } from '../catalog/repository'
import type { CreateOutcome } from '../catalog/service'
import { type RouteAttrs, routesRepository } from './repository'

/**
 * Routes write side. Each write executes inside ONE db.transaction; composition math is delegated
 * to @coleta/core; the tenant always comes from the caller, never from the payload. As in catalog, a
 * target set equal to the current one does NOT version — which is exactly what makes
 * `PUT /routes/{id}/localities` idempotent, as a PUT must be.
 */
export function createRoutesService(db: Db) {
  /** Every referenced locality must exist ACTIVE in the tenant, else the whole write is rejected. */
  async function assertLocalitiesExist(
    repo: ReturnType<typeof routesRepository>,
    companyId: string,
    ids: string[],
  ): Promise<void> {
    const unique = [...new Set(ids)]
    const found = await repo.activeLocalityIds(companyId, unique)
    if (found.length !== unique.length) reject('unknown or inactive locality')
  }

  /**
   * Every driver id the payload carries must hold an ACTIVE driver membership in the tenant. An
   * absent id (a patch leaving a field alone, or a null clearing the substitute) is nothing to check.
   */
  async function assertDriversExist(
    repo: ReturnType<typeof routesRepository>,
    companyId: string,
    ids: (string | null | undefined)[],
  ): Promise<void> {
    for (const id of ids) {
      if (id && !(await repo.isActiveDriver(companyId, id))) reject('driver not found')
    }
  }

  return {
    createRoute(companyId: string, cmd: CreateRoute): Promise<CreateOutcome> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (await repo.findRoute(companyId, cmd.id)) return { created: false }
        await assertLocalitiesExist(repo, companyId, cmd.locality_ids)
        await assertDriversExist(repo, companyId, [cmd.driver_id, cmd.substitute_driver_id])
        await repo.insertRoute({
          id: cmd.id,
          companyId,
          name: cmd.name,
          weekday: cmd.weekday,
          driverId: cmd.driver_id,
          substituteDriverId: cmd.substitute_driver_id ?? null,
        })
        await repo.appendRouteVersion(companyId, cmd.id, [...new Set(cmd.locality_ids)], 'init')
        await repo.replaceQualityTests(cmd.id, cmd.quality.tests)
        return { created: true }
      })
    },

    /** Attribute patch only — never versions. */
    patchRoute(companyId: string, id: string, patch: PatchRoute): Promise<void> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (!(await repo.findRoute(companyId, id))) reject('route not found')
        await assertDriversExist(repo, companyId, [patch.driver_id, patch.substitute_driver_id])
        // substitute_driver_id: undefined = untouched; null = cleared — definedOnly keeps the null.
        const attrs: RouteAttrs = definedOnly({
          name: patch.name,
          weekday: patch.weekday,
          driverId: patch.driver_id,
          substituteDriverId: patch.substitute_driver_id,
        })
        await repo.updateRouteAttrs(companyId, id, attrs)
      })
    },

    /** Target-set diff → a new version only when the set actually changed. Same target → no version. */
    setLocalities(companyId: string, id: string, body: SetRouteLocalities): Promise<void> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (!(await repo.findRoute(companyId, id))) reject('route not found')
        await assertLocalitiesExist(repo, companyId, body.locality_ids)
        const current = await repo.currentLocalityIds(id)
        const change = applyComposeLocalities({ current, target: body.locality_ids })
        if (change === null) return
        await repo.appendRouteVersion(companyId, id, change.localityIds, 'compose')
      })
    },

    /** Replaces the whole quality set — never versions. */
    setQuality(companyId: string, id: string, body: SetRouteQuality): Promise<void> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (!(await repo.findRoute(companyId, id))) reject('route not found')
        await repo.replaceQualityTests(id, body.tests)
      })
    },
  }
}

export type RoutesService = ReturnType<typeof createRoutesService>
