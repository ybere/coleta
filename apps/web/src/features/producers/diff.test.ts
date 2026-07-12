import { UUID_V7_RE } from '@coleta/contracts'
import { describe, expect, it, vi } from 'vitest'
import { type ProducerFormValues, planProducerCommands, runProducerPlan } from './diff'

const PRODUCER_ID = '018f0000-0000-7000-8000-000000000001'
const LOCALITY_A = '018f0000-0000-7000-8000-0000000000aa'
const LOCALITY_B = '018f0000-0000-7000-8000-0000000000bb'

const base: ProducerFormValues = {
  id: PRODUCER_ID,
  name: 'Sítio Boa Vista',
  locality_id: LOCALITY_A,
  active: true,
}

describe('planProducerCommands', () => {
  it('emits a single create-producer for a new producer (original null)', () => {
    const plan = planProducerCommands(null, base)
    expect(plan).toEqual([
      {
        kind: 'create-producer',
        payload: {
          id: PRODUCER_ID,
          name: 'Sítio Boa Vista',
          locality_id: LOCALITY_A,
          active: true,
        },
      },
    ])
  })

  it('emits only a describe-producer when only the name changed', () => {
    const plan = planProducerCommands(base, { ...base, name: 'Novo Nome' })
    expect(plan).toEqual([
      { kind: 'describe-producer', payload: { id: PRODUCER_ID, name: 'Novo Nome' } },
    ])
  })

  it('emits only a describe-producer when only the phone changed', () => {
    const plan = planProducerCommands(base, { ...base, phone: '11999990000' })
    expect(plan).toEqual([
      { kind: 'describe-producer', payload: { id: PRODUCER_ID, phone: '11999990000' } },
    ])
  })

  it('emits only a move-producer when only the locality changed', () => {
    const plan = planProducerCommands(base, { ...base, locality_id: LOCALITY_B })
    expect(plan).toHaveLength(1)
    expect(plan[0]?.kind).toBe('move-producer')
    expect(plan[0]?.payload).toMatchObject({
      producer_id: PRODUCER_ID,
      to_locality_id: LOCALITY_B,
    })
    expect((plan[0]?.payload as { id: string } | undefined)?.id).toMatch(UUID_V7_RE)
  })

  it('emits only a set-producer-active when only the active flag toggled', () => {
    const plan = planProducerCommands(base, { ...base, active: false })
    expect(plan).toHaveLength(1)
    expect(plan[0]?.kind).toBe('set-producer-active')
    expect(plan[0]?.payload).toMatchObject({ producer_id: PRODUCER_ID, active: false })
    expect((plan[0]?.payload as { id: string } | undefined)?.id).toMatch(UUID_V7_RE)
  })

  it('emits describe, move and set-active in a stable order for a combined edit', () => {
    const plan = planProducerCommands(base, {
      ...base,
      name: 'Novo Nome',
      locality_id: LOCALITY_B,
      active: false,
    })
    expect(plan.map((command) => command.kind)).toEqual([
      'describe-producer',
      'move-producer',
      'set-producer-active',
    ])
  })

  it('emits an empty plan when nothing changed', () => {
    expect(planProducerCommands(base, { ...base })).toEqual([])
  })
})

describe('runProducerPlan', () => {
  it('executes serially and stops at the first non-accepted result', async () => {
    const describeProducer = vi.fn().mockResolvedValue({ status: 'accepted', id: PRODUCER_ID })
    const moveProducer = vi
      .fn()
      .mockResolvedValue({ status: 'rejected', id: LOCALITY_B, reason: 'locality inactive' })
    const setProducerActive = vi.fn()

    const catalog = {
      describeProducer,
      moveProducer,
      setProducerActive,
    } as unknown as Parameters<typeof runProducerPlan>[0]

    const plan = planProducerCommands(base, {
      ...base,
      name: 'Novo Nome',
      locality_id: LOCALITY_B,
      active: false,
    })

    const outcome = await runProducerPlan(catalog, plan)

    expect(describeProducer).toHaveBeenCalledTimes(1)
    expect(moveProducer).toHaveBeenCalledTimes(1)
    expect(setProducerActive).not.toHaveBeenCalled()
    expect(outcome.ok).toBe(false)
    expect(outcome.rejected).toMatchObject({ status: 'rejected', reason: 'locality inactive' })
    expect(outcome.results).toHaveLength(2)
  })

  it('treats a duplicate result as success and does not abort the plan', async () => {
    const describeProducer = vi.fn().mockResolvedValue({ status: 'duplicate', id: PRODUCER_ID })
    const setProducerActive = vi.fn().mockResolvedValue({ status: 'accepted', id: PRODUCER_ID })

    const catalog = {
      describeProducer,
      setProducerActive,
    } as unknown as Parameters<typeof runProducerPlan>[0]

    const plan = planProducerCommands(base, { ...base, name: 'Novo Nome', active: false })

    const outcome = await runProducerPlan(catalog, plan)

    expect(describeProducer).toHaveBeenCalledTimes(1)
    expect(setProducerActive).toHaveBeenCalledTimes(1)
    expect(outcome.ok).toBe(true)
  })
})
