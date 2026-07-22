import { SdkError } from '@coleta/sdk'
import { describe, expect, it, vi } from 'vitest'
import { planRouteWrites, type RouteFormValues, runRoutePlan } from './diff'

const ROUTE_ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const DRIVER_A = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const DRIVER_B = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'
const LOC_A = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5aaa'
const LOC_B = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5abb'

const original: RouteFormValues = {
  id: ROUTE_ID,
  name: 'Rota Sul',
  weekday: 'tuesday',
  driver_id: DRIVER_A,
  substitute_driver_id: null,
  locality_ids: [LOC_A],
  tests: [
    { type: 'temperature', enabled: true, evidence: 'photo' },
    { type: 'alizarol', enabled: false, evidence: 'none' },
    { type: 'ph', enabled: false, evidence: 'none' },
  ],
}

describe('planRouteWrites', () => {
  it('plans a single create when there is no original', () => {
    expect(planRouteWrites(null, original)).toEqual([
      {
        kind: 'create',
        payload: {
          id: ROUTE_ID,
          name: 'Rota Sul',
          weekday: 'tuesday',
          driver_id: DRIVER_A,
          locality_ids: [LOC_A],
          quality: { tests: original.tests },
        },
      },
    ])
  })

  it('plans nothing when nothing changed', () => {
    expect(planRouteWrites(original, { ...original })).toEqual([])
  })

  it('plans only a patch when name and driver changed, carrying no route id', () => {
    expect(
      planRouteWrites(original, { ...original, name: 'Rota Sul 2', driver_id: DRIVER_B }),
    ).toEqual([{ kind: 'patch', payload: { name: 'Rota Sul 2', driver_id: DRIVER_B } }])
  })

  it('sends an explicit null to clear the substitute driver', () => {
    const withSubstitute = { ...original, substitute_driver_id: DRIVER_B }
    expect(
      planRouteWrites(withSubstitute, { ...withSubstitute, substitute_driver_id: null }),
    ).toEqual([{ kind: 'patch', payload: { substitute_driver_id: null } }])
  })

  it('plans the localities sub-resource with the full target set when localities changed', () => {
    expect(planRouteWrites(original, { ...original, locality_ids: [LOC_A, LOC_B] })).toEqual([
      { kind: 'localities', locality_ids: [LOC_A, LOC_B] },
    ])
  })

  it('treats locality order as irrelevant — same set, no write', () => {
    const base = { ...original, locality_ids: [LOC_A, LOC_B] }
    expect(planRouteWrites(base, { ...base, locality_ids: [LOC_B, LOC_A] })).toEqual([])
  })

  it('plans the quality sub-resource when a test changed, carrying the full set', () => {
    const tests = [
      { type: 'temperature' as const, enabled: true, evidence: 'video' as const },
      { type: 'alizarol' as const, enabled: false, evidence: 'none' as const },
      { type: 'ph' as const, enabled: false, evidence: 'none' as const },
    ]
    expect(planRouteWrites(original, { ...original, tests })).toEqual([{ kind: 'quality', tests }])
  })

  it('keeps the stable order patch -> localities -> quality on a combined edit', () => {
    const plan = planRouteWrites(original, {
      ...original,
      name: 'Rota Nova',
      locality_ids: [LOC_B],
      tests: [
        { type: 'temperature', enabled: false, evidence: 'none' },
        { type: 'alizarol', enabled: false, evidence: 'none' },
        { type: 'ph', enabled: false, evidence: 'none' },
      ],
    })
    expect(plan.map((step) => step.kind)).toEqual(['patch', 'localities', 'quality'])
  })
})

describe('runRoutePlan', () => {
  it('stops at the first refusal and surfaces its problem code', async () => {
    const patch = vi.fn().mockResolvedValue({})
    const setLocalities = vi.fn().mockRejectedValue(
      new SdkError(404, {
        type: '/errors/unknown-or-inactive-locality',
        title: 'Unknown or inactive locality',
        status: 404,
        code: 'unknown or inactive locality',
      }),
    )
    const setQuality = vi.fn()
    const routes = { patch, setLocalities, setQuality } as unknown as Parameters<
      typeof runRoutePlan
    >[0]

    const plan = planRouteWrites(original, {
      ...original,
      name: 'Rota Nova',
      locality_ids: [LOC_B],
      tests: [
        { type: 'temperature', enabled: false, evidence: 'none' },
        { type: 'alizarol', enabled: false, evidence: 'none' },
        { type: 'ph', enabled: false, evidence: 'none' },
      ],
    })
    const outcome = await runRoutePlan(routes, ROUTE_ID, plan)

    expect(setQuality).not.toHaveBeenCalled()
    expect(outcome).toEqual({ ok: false, code: 'unknown or inactive locality' })
  })

  it('names the route by the path on every sub-resource write', async () => {
    const setLocalities = vi.fn().mockResolvedValue({})
    const routes = { setLocalities } as unknown as Parameters<typeof runRoutePlan>[0]

    await runRoutePlan(routes, ROUTE_ID, [{ kind: 'localities', locality_ids: [LOC_B] }])

    expect(setLocalities).toHaveBeenCalledWith(ROUTE_ID, { locality_ids: [LOC_B] })
  })
})
