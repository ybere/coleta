import type { CreateRoute, PatchRoute, QualityTest, Weekday } from '@coleta/contracts'
import type { RoutesClient } from '@coleta/sdk'
import { SdkError } from '@coleta/sdk'

/** Flat editor state. `id` is the route id (existing one when editing, a fresh one when creating). */
export type RouteFormValues = {
  id: string
  name: string
  weekday: Weekday
  driver_id: string
  /** null = no substitute (an explicit null in the patch clears it on the server). */
  substitute_driver_id: string | null
  locality_ids: string[]
  tests: QualityTest[]
}

export type WriteStep =
  | { kind: 'create'; payload: CreateRoute }
  | { kind: 'patch'; payload: PatchRoute }
  | { kind: 'localities'; locality_ids: string[] }
  | { kind: 'quality'; tests: QualityTest[] }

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
 * Compute the ordered plan for the single "Salvar rota" button. Attributes, composition and quality
 * are separate resources with separate audit semantics, so the editor state is diffed here into
 * separate writes. Stable order: patch -> localities -> quality.
 */
export function planRouteWrites(
  original: RouteFormValues | null,
  edited: RouteFormValues,
): WriteStep[] {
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

  const plan: WriteStep[] = []

  const nameChanged = edited.name !== original.name
  const weekdayChanged = edited.weekday !== original.weekday
  const driverChanged = edited.driver_id !== original.driver_id
  const substituteChanged = edited.substitute_driver_id !== original.substitute_driver_id
  if (nameChanged || weekdayChanged || driverChanged || substituteChanged) {
    plan.push({
      kind: 'patch',
      payload: {
        ...(nameChanged ? { name: edited.name } : {}),
        ...(weekdayChanged ? { weekday: edited.weekday } : {}),
        ...(driverChanged ? { driver_id: edited.driver_id } : {}),
        ...(substituteChanged ? { substitute_driver_id: edited.substitute_driver_id } : {}),
      },
    })
  }

  if (!sameSet(edited.locality_ids, original.locality_ids)) {
    plan.push({ kind: 'localities', locality_ids: edited.locality_ids })
  }

  if (!sameTests(edited.tests, original.tests)) {
    plan.push({ kind: 'quality', tests: edited.tests })
  }

  return plan
}

/** `ok: false` carries the problem code the API refused with, ready for the screen's message table. */
export type PlanOutcome = { ok: true } | { ok: false; code?: string }

function dispatch(routes: RoutesClient, id: string, step: WriteStep): Promise<unknown> {
  switch (step.kind) {
    case 'create':
      return routes.create(step.payload)
    case 'patch':
      return routes.patch(id, step.payload)
    case 'localities':
      return routes.setLocalities(id, { locality_ids: step.locality_ids })
    case 'quality':
      return routes.setQuality(id, { tests: step.tests })
  }
}

/**
 * Execute the plan SERIALLY, stopping at the first refusal. Every step is idempotent — a repeated
 * create answers 200 with the existing route, and each PUT states an end state — so replaying a Save
 * that failed halfway is safe.
 */
export async function runRoutePlan(
  routes: RoutesClient,
  id: string,
  plan: WriteStep[],
): Promise<PlanOutcome> {
  for (const step of plan) {
    try {
      await dispatch(routes, id, step)
    } catch (error) {
      if (error instanceof SdkError) return { ok: false, code: error.code }
      throw error
    }
  }
  return { ok: true }
}
