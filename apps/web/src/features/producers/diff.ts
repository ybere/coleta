import type { CreateProducer, PatchProducer } from '@coleta/contracts'
import type { CatalogClient } from '@coleta/sdk'
import { SdkError } from '@coleta/sdk'

/** Flat form state for a producer. `id` is the producer id (existing one when editing, a fresh one when creating). */
export type ProducerFormValues = {
  id: string
  name: string
  phone?: string
  locality_id: string
  active: boolean
}

/**
 * One step of a Save. The API keeps attributes and composition apart — a PATCH edits what does not
 * version, and each PUT states one desired end state for what does (ADR-0008) — so a multi-field edit
 * is still decomposed here, into an ORDERED list.
 */
export type WriteStep =
  | { kind: 'create'; payload: CreateProducer }
  | { kind: 'patch'; payload: PatchProducer }
  | { kind: 'locality'; locality_id: string }
  | { kind: 'active'; active: boolean }

/**
 * Compute the ordered plan for a producer Save. `original === null` means a new producer.
 * Order for combined edits is stable: patch -> locality -> active.
 */
export function planProducerWrites(
  original: ProducerFormValues | null,
  edited: ProducerFormValues,
): WriteStep[] {
  if (original === null) {
    const payload: CreateProducer = {
      id: edited.id,
      name: edited.name,
      locality_id: edited.locality_id,
      active: edited.active,
      ...(edited.phone !== undefined ? { phone: edited.phone } : {}),
    }
    return [{ kind: 'create', payload }]
  }

  const plan: WriteStep[] = []

  const nameChanged = edited.name !== original.name
  const phoneChanged = edited.phone !== original.phone
  if (nameChanged || phoneChanged) {
    plan.push({
      kind: 'patch',
      payload: {
        ...(nameChanged ? { name: edited.name } : {}),
        ...(phoneChanged ? { phone: edited.phone } : {}),
      },
    })
  }

  if (edited.locality_id !== original.locality_id) {
    plan.push({ kind: 'locality', locality_id: edited.locality_id })
  }

  if (edited.active !== original.active) {
    plan.push({ kind: 'active', active: edited.active })
  }

  return plan
}

/** `ok: false` carries the problem code the API refused with, ready for the screen's message table. */
export type PlanOutcome = { ok: true } | { ok: false; code?: string }

function dispatch(catalog: CatalogClient, id: string, step: WriteStep): Promise<unknown> {
  switch (step.kind) {
    case 'create':
      return catalog.createProducer(step.payload)
    case 'patch':
      return catalog.patchProducer(id, step.payload)
    case 'locality':
      return catalog.setProducerLocality(id, { locality_id: step.locality_id })
    case 'active':
      return catalog.setProducerActive(id, { active: step.active })
  }
}

/**
 * Execute the plan SERIALLY, stopping at the first refusal so the caller can surface its code.
 *
 * A retried create is a success on the server (re-posting the same id answers 200 with the existing
 * producer), so replaying a Save that failed halfway is safe — which is exactly why the id is
 * generated on this side.
 */
export async function runProducerPlan(
  catalog: CatalogClient,
  id: string,
  plan: WriteStep[],
): Promise<PlanOutcome> {
  for (const step of plan) {
    try {
      await dispatch(catalog, id, step)
    } catch (error) {
      if (error instanceof SdkError) return { ok: false, code: error.code }
      throw error
    }
  }
  return { ok: true }
}
