import { SdkError } from '@coleta/sdk'
import { describe, expect, it, vi } from 'vitest'
import { type ProducerFormValues, planProducerWrites, runProducerPlan } from './diff'

const PRODUCER_ID = '018f0000-0000-7000-8000-000000000001'
const LOCALITY_A = '018f0000-0000-7000-8000-0000000000aa'
const LOCALITY_B = '018f0000-0000-7000-8000-0000000000bb'

const base: ProducerFormValues = {
  id: PRODUCER_ID,
  name: 'Sítio Boa Vista',
  locality_id: LOCALITY_A,
  active: true,
}

const problem = (code: string, status: number) =>
  new SdkError(status, { type: `/errors/${code}`, title: code, status, code })

describe('planProducerWrites', () => {
  it('emits a single create for a new producer (original null)', () => {
    expect(planProducerWrites(null, base)).toEqual([
      {
        kind: 'create',
        payload: {
          id: PRODUCER_ID,
          name: 'Sítio Boa Vista',
          locality_id: LOCALITY_A,
          active: true,
        },
      },
    ])
  })

  it('emits only a patch when only the name changed', () => {
    expect(planProducerWrites(base, { ...base, name: 'Novo Nome' })).toEqual([
      { kind: 'patch', payload: { name: 'Novo Nome' } },
    ])
  })

  it('emits only a patch when only the phone changed', () => {
    expect(planProducerWrites(base, { ...base, phone: '11999990000' })).toEqual([
      { kind: 'patch', payload: { phone: '11999990000' } },
    ])
  })

  it('never repeats the producer id in a body — the path names it once', () => {
    const [step] = planProducerWrites(base, { ...base, name: 'Novo Nome' })
    expect(step && 'payload' in step && 'id' in step.payload).toBe(false)
  })

  it('emits only the locality sub-resource when only the locality changed', () => {
    expect(planProducerWrites(base, { ...base, locality_id: LOCALITY_B })).toEqual([
      { kind: 'locality', locality_id: LOCALITY_B },
    ])
  })

  it('emits only the active sub-resource when only the active flag toggled', () => {
    expect(planProducerWrites(base, { ...base, active: false })).toEqual([
      { kind: 'active', active: false },
    ])
  })

  it('emits patch, locality and active in a stable order for a combined edit', () => {
    const plan = planProducerWrites(base, {
      ...base,
      name: 'Novo Nome',
      locality_id: LOCALITY_B,
      active: false,
    })
    expect(plan.map((step) => step.kind)).toEqual(['patch', 'locality', 'active'])
  })

  it('emits an empty plan when nothing changed', () => {
    expect(planProducerWrites(base, { ...base })).toEqual([])
  })
})

describe('runProducerPlan', () => {
  it('executes serially and stops at the first refusal, surfacing its code', async () => {
    const patchProducer = vi.fn().mockResolvedValue({})
    const setProducerLocality = vi
      .fn()
      .mockRejectedValue(problem('destination locality not found', 404))
    const setProducerActive = vi.fn()

    const catalog = {
      patchProducer,
      setProducerLocality,
      setProducerActive,
    } as unknown as Parameters<typeof runProducerPlan>[0]

    const plan = planProducerWrites(base, {
      ...base,
      name: 'Novo Nome',
      locality_id: LOCALITY_B,
      active: false,
    })

    const outcome = await runProducerPlan(catalog, PRODUCER_ID, plan)

    expect(patchProducer).toHaveBeenCalledTimes(1)
    expect(setProducerLocality).toHaveBeenCalledTimes(1)
    expect(setProducerActive).not.toHaveBeenCalled()
    expect(outcome).toEqual({ ok: false, code: 'destination locality not found' })
  })

  it('passes the producer id in the path position, never in the body', async () => {
    const setProducerActive = vi.fn().mockResolvedValue({})
    const catalog = { setProducerActive } as unknown as Parameters<typeof runProducerPlan>[0]

    await runProducerPlan(catalog, PRODUCER_ID, [{ kind: 'active', active: false }])

    expect(setProducerActive).toHaveBeenCalledWith(PRODUCER_ID, { active: false })
  })

  it('rethrows anything that is not an API refusal — a bug must not read as a rejected save', async () => {
    const patchProducer = vi.fn().mockRejectedValue(new TypeError('boom'))
    const catalog = { patchProducer } as unknown as Parameters<typeof runProducerPlan>[0]

    await expect(
      runProducerPlan(catalog, PRODUCER_ID, [{ kind: 'patch', payload: { name: 'x' } }]),
    ).rejects.toBeInstanceOf(TypeError)
  })

  it('reports success when every step went through', async () => {
    const patchProducer = vi.fn().mockResolvedValue({})
    const setProducerActive = vi.fn().mockResolvedValue({})
    const catalog = { patchProducer, setProducerActive } as unknown as Parameters<
      typeof runProducerPlan
    >[0]

    const plan = planProducerWrites(base, { ...base, name: 'Novo Nome', active: false })
    const outcome = await runProducerPlan(catalog, PRODUCER_ID, plan)

    expect(patchProducer).toHaveBeenCalledTimes(1)
    expect(setProducerActive).toHaveBeenCalledTimes(1)
    expect(outcome).toEqual({ ok: true })
  })
})
