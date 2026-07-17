import type {
  CommandResult,
  ComposeRouteLocalities,
  ConfigureRouteQuality,
  CreateRoute,
  DescribeRoute,
} from '@coleta/contracts'
import { applyComposeLocalities } from '@coleta/core'
import type { Db } from '../catalog/repository'
import { type RouteAttrs, routesRepository } from './repository'

const accepted = (id: string): CommandResult => ({ status: 'accepted', id })
const duplicate = (id: string): CommandResult => ({ status: 'duplicate', id })
const rejected = (id: string, reason: string): CommandResult => ({ status: 'rejected', id, reason })

/** Strips undefined keys so describe patches only the fields the caller actually sent. */
function definedOnly<T extends Record<string, unknown>>(input: T): Partial<T> {
  const out: Partial<T> = {}
  for (const key of Object.keys(input) as (keyof T)[]) {
    if (input[key] !== undefined) out[key] = input[key]
  }
  return out
}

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

  return {
    createRoute(companyId: string, cmd: CreateRoute): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const repo = routesRepository(tx)
        if (await repo.findRoute(companyId, cmd.id)) return duplicate(cmd.id)
        if (await missingLocalities(repo, companyId, cmd.locality_ids)) {
          return rejected(cmd.id, 'unknown or inactive locality')
        }
        if (!(await repo.isActiveDriver(companyId, cmd.driver_id))) {
          return rejected(cmd.id, 'driver not found')
        }
        if (
          cmd.substitute_driver_id &&
          !(await repo.isActiveDriver(companyId, cmd.substitute_driver_id))
        ) {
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
        if (cmd.driver_id && !(await repo.isActiveDriver(companyId, cmd.driver_id))) {
          return rejected(cmd.id, 'driver not found')
        }
        if (
          cmd.substitute_driver_id &&
          !(await repo.isActiveDriver(companyId, cmd.substitute_driver_id))
        ) {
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
