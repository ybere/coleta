import type {
  CommandResult,
  ComposeRouteLocalities,
  ConfigureRouteQuality,
  CreateRoute,
  DescribeRoute,
} from '@coleta/contracts'
import { applyComposeLocalities } from '@coleta/core'
import { accepted, duplicate, rejected } from '../../lib/command-result'
import { definedOnly } from '../../lib/defined-only'
import type { Db } from '../catalog/repository'
import { type RouteAttrs, routesRepository } from './repository'

/**
 * Routes write side. Each command executes inside ONE db.transaction; composition math is delegated
 * to @coleta/core; the tenant always comes from the caller, never from the payload. The dev master
 * pattern of catalog holds: a target set equal to the current one does NOT version (which also makes
 * compose-localities naturally idempotent under replay).
 */
export function createRoutesService(db: Db) {
  /** Every referenced locality must exist ACTIVE in the tenant, else the whole command is rejected. */
  async function missingLocalities(
    repo: ReturnType<typeof routesRepository>,
    companyId: string,
    ids: string[],
  ): Promise<boolean> {
    const unique = [...new Set(ids)]
    const found = await repo.activeLocalityIds(companyId, unique)
    return found.length !== unique.length
  }

  /**
   * Every driver id the command carries must hold an ACTIVE driver membership in the tenant. An
   * absent id (describe leaving a field alone, or a null clearing the substitute) is nothing to check.
   */
  async function unknownDriver(
    repo: ReturnType<typeof routesRepository>,
    companyId: string,
    ids: (string | null | undefined)[],
  ): Promise<boolean> {
    for (const id of ids) {
      if (id && !(await repo.isActiveDriver(companyId, id))) return true
    }
    return false
  }

  return {
    createRoute(companyId: string, cmd: CreateRoute): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (await repo.findRoute(companyId, cmd.id)) return duplicate(cmd.id)
        if (await missingLocalities(repo, companyId, cmd.locality_ids)) {
          return rejected(cmd.id, 'unknown or inactive locality')
        }
        if (await unknownDriver(repo, companyId, [cmd.driver_id, cmd.substitute_driver_id])) {
          return rejected(cmd.id, 'driver not found')
        }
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
        return accepted(cmd.id)
      })
    },

    /** Attribute patch only — never versions. `id` IS the route id. */
    describeRoute(companyId: string, cmd: DescribeRoute): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (!(await repo.findRoute(companyId, cmd.id))) return rejected(cmd.id, 'route not found')
        if (await unknownDriver(repo, companyId, [cmd.driver_id, cmd.substitute_driver_id])) {
          return rejected(cmd.id, 'driver not found')
        }
        // substitute_driver_id: undefined = untouched; null = cleared — definedOnly keeps the null.
        const attrs: RouteAttrs = definedOnly({
          name: cmd.name,
          weekday: cmd.weekday,
          driverId: cmd.driver_id,
          substituteDriverId: cmd.substitute_driver_id,
        })
        await repo.updateRouteAttrs(companyId, cmd.id, attrs)
        return accepted(cmd.id)
      })
    },

    /** Target-set diff → new version only when the set changed. Same target (or replay) → accepted, no version. */
    composeLocalities(companyId: string, cmd: ComposeRouteLocalities): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (!(await repo.findRoute(companyId, cmd.route_id))) {
          return rejected(cmd.id, 'route not found')
        }
        if (await missingLocalities(repo, companyId, cmd.locality_ids)) {
          return rejected(cmd.id, 'unknown or inactive locality')
        }
        const current = await repo.currentLocalityIds(cmd.route_id)
        const change = applyComposeLocalities({ current, target: cmd.locality_ids })
        if (change === null) return accepted(cmd.id)
        await repo.appendRouteVersion(companyId, cmd.route_id, change.localityIds, 'compose')
        return accepted(cmd.id)
      })
    },

    /** Replaces the whole quality set — never versions. */
    configureQuality(companyId: string, cmd: ConfigureRouteQuality): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (!(await repo.findRoute(companyId, cmd.route_id))) {
          return rejected(cmd.id, 'route not found')
        }
        await repo.replaceQualityTests(cmd.route_id, cmd.tests)
        return accepted(cmd.id)
      })
    },
  }
}

export type RoutesService = ReturnType<typeof createRoutesService>
