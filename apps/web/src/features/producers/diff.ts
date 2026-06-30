import type {
  CommandResult,
  CreateProducer,
  DescribeProducer,
  MoveProducer,
  SetProducerActive,
} from '@coleta/contracts'
import type { Sdk } from '@coleta/sdk'
import { uuidv7 } from '../../lib/ids'

/** Flat form state for a producer. `id` is the producer id (existing one when editing, a fresh one when creating). */
export type ProducerFormValues = {
  id: string
  name: string
  phone?: string
  locality_id: string
  active: boolean
}

/**
 * A single-intent command descriptor. The backend NEVER mixes effects, so a multi-field
 * edit is decomposed here into an ORDERED list of single-intent commands.
 */
export type CommandIntent =
  | { kind: 'create-producer'; payload: CreateProducer }
  | { kind: 'describe-producer'; payload: DescribeProducer }
  | { kind: 'move-producer'; payload: MoveProducer }
  | { kind: 'set-producer-active'; payload: SetProducerActive }

/**
 * Compute the ordered command plan for a producer Save. `original === null` means a new producer.
 * Order for combined edits is stable: describe -> move -> set-active.
 * `newEventId` is injectable so the plan is deterministic under test.
 */
export function planProducerCommands(
  original: ProducerFormValues | null,
  edited: ProducerFormValues,
  newEventId: () => string = uuidv7,
): CommandIntent[] {
  if (original === null) {
    const payload: CreateProducer = {
      id: edited.id,
      name: edited.name,
      locality_id: edited.locality_id,
      active: edited.active,
      ...(edited.phone !== undefined ? { phone: edited.phone } : {}),
    }
    return [{ kind: 'create-producer', payload }]
  }

  const plan: CommandIntent[] = []

  const nameChanged = edited.name !== original.name
  const phoneChanged = edited.phone !== original.phone
  if (nameChanged || phoneChanged) {
    const payload: DescribeProducer = {
      id: edited.id,
      ...(nameChanged ? { name: edited.name } : {}),
      ...(phoneChanged ? { phone: edited.phone } : {}),
    }
    plan.push({ kind: 'describe-producer', payload })
  }

  if (edited.locality_id !== original.locality_id) {
    plan.push({
      kind: 'move-producer',
      payload: { id: newEventId(), producer_id: edited.id, to_locality_id: edited.locality_id },
    })
  }

  if (edited.active !== original.active) {
    plan.push({
      kind: 'set-producer-active',
      payload: { id: newEventId(), producer_id: edited.id, active: edited.active },
    })
  }

  return plan
}

type CatalogClient = Sdk['catalog']

export type PlanOutcome = {
  ok: boolean
  results: CommandResult[]
  rejected?: CommandResult
}

function dispatch(catalog: CatalogClient, intent: CommandIntent): Promise<CommandResult> {
  switch (intent.kind) {
    case 'create-producer':
      return catalog.createProducer(intent.payload)
    case 'describe-producer':
      return catalog.describeProducer(intent.payload)
    case 'move-producer':
      return catalog.moveProducer(intent.payload)
    case 'set-producer-active':
      return catalog.setProducerActive(intent.payload)
  }
}

/**
 * Execute the plan SERIALLY through the SDK, stopping at the first result that is neither `accepted`
 * nor `duplicate` so the caller can surface its `reason`. `duplicate` is idempotent success (the command
 * already took effect on an earlier attempt), so it must not abort the rest of the plan — matching how
 * the localities Save treats `duplicate`.
 */
export async function runProducerPlan(
  catalog: CatalogClient,
  plan: CommandIntent[],
): Promise<PlanOutcome> {
  const results: CommandResult[] = []
  for (const intent of plan) {
    const result = await dispatch(catalog, intent)
    results.push(result)
    if (result.status !== 'accepted' && result.status !== 'duplicate') {
      return { ok: false, results, rejected: result }
    }
  }
  return { ok: true, results }
}
