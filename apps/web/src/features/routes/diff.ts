import type {
  CommandResult,
  ComposeRouteLocalities,
  ConfigureRouteQuality,
  CreateRoute,
  DescribeRoute,
  QualityTest,
  Weekday,
} from '@coleta/contracts'
import type { RoutesClient } from '@coleta/sdk'
import { uuidv7 } from '../../lib/ids'

/** Flat editor state. `id` is the route id (existing one when editing, a fresh one when creating). */
export type RouteFormValues = {
  id: string
  name: string
  weekday: Weekday
  driver_id: string
  /** null = no substitute (an explicit null in describe clears it on the server). */
  substitute_driver_id: string | null
  locality_ids: string[]
  tests: QualityTest[]
}

export type CommandIntent =
  | { kind: 'create'; payload: CreateRoute }
  | { kind: 'describe'; payload: DescribeRoute }
  | { kind: 'compose-localities'; payload: ComposeRouteLocalities }
  | { kind: 'configure-quality'; payload: ConfigureRouteQuality }

const sameSet = (a: string[], b: string[]) => {
  if (a.length !== b.length) return false
  const sortedA = [...a].sort()
  const sortedB = [...b].sort()
  return sortedA.every((value, i) => value === sortedB[i])
}

const sameTests = (a: QualityTest[], b: QualityTest[]) =>
  a.length === b.length &&
  a.every((test) => {
    const other = b.find((candidate) => candidate.type === test.type)
    return other !== undefined && other.enabled === test.enabled && other.evidence === test.evidence
  })

/**
 * Compute the ordered command plan for the single "Salvar rota" button. The backend never mixes
 * effects (describe/compose/configure are separate commands with separate audit semantics), so the
 * editor state is diffed here into single-intent commands. Stable order: describe -> compose -> configure.
 */
export function planRouteCommands(
  original: RouteFormValues | null,
  edited: RouteFormValues,
  newEventId: () => string = uuidv7,
): CommandIntent[] {
  if (original === null) {
    const payload: CreateRoute = {
      id: edited.id,
      name: edited.name,
      weekday: edited.weekday,
      driver_id: edited.driver_id,
      locality_ids: edited.locality_ids,
      quality: { tests: edited.tests },
      ...(edited.substitute_driver_id ? { substitute_driver_id: edited.substitute_driver_id } : {}),
    }
    return [{ kind: 'create', payload }]
  }

  const plan: CommandIntent[] = []

  const nameChanged = edited.name !== original.name
  const weekdayChanged = edited.weekday !== original.weekday
  const driverChanged = edited.driver_id !== original.driver_id
  const substituteChanged = edited.substitute_driver_id !== original.substitute_driver_id
  if (nameChanged || weekdayChanged || driverChanged || substituteChanged) {
    plan.push({
      kind: 'describe',
      payload: {
        id: edited.id,
        ...(nameChanged ? { name: edited.name } : {}),
        ...(weekdayChanged ? { weekday: edited.weekday } : {}),
        ...(driverChanged ? { driver_id: edited.driver_id } : {}),
        ...(substituteChanged ? { substitute_driver_id: edited.substitute_driver_id } : {}),
      },
    })
  }

  if (!sameSet(edited.locality_ids, original.locality_ids)) {
    plan.push({
      kind: 'compose-localities',
      payload: { id: newEventId(), route_id: edited.id, locality_ids: edited.locality_ids },
    })
  }

  if (!sameTests(edited.tests, original.tests)) {
    plan.push({
      kind: 'configure-quality',
      payload: { id: newEventId(), route_id: edited.id, tests: edited.tests },
    })
  }

  return plan
}

export type PlanOutcome = { ok: boolean; results: CommandResult[]; rejected?: CommandResult }

function dispatch(routes: RoutesClient, intent: CommandIntent): Promise<CommandResult> {
  switch (intent.kind) {
    case 'create':
      return routes.create(intent.payload)
    case 'describe':
      return routes.describe(intent.payload)
    case 'compose-localities':
      return routes.composeLocalities(intent.payload)
    case 'configure-quality':
      return routes.configureQuality(intent.payload)
  }
}

/** Execute the plan SERIALLY, stopping at the first result that is neither accepted nor duplicate. */
export async function runRoutePlan(
  routes: RoutesClient,
  plan: CommandIntent[],
): Promise<PlanOutcome> {
  const results: CommandResult[] = []
  for (const intent of plan) {
    const result = await dispatch(routes, intent)
    results.push(result)
    if (result.status !== 'accepted' && result.status !== 'duplicate') {
      return { ok: false, results, rejected: result }
    }
  }
  return { ok: true, results }
}
