import { describe, expect, it } from 'vitest'
import { planRouteCommands, type RouteFormValues } from './diff'

const ROUTE_ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const DRIVER_A = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const DRIVER_B = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'
const LOC_A = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5aaa'
const LOC_B = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5abb'
const EVENT = '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5a99'
const newEventId = () => EVENT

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

describe('planRouteCommands', () => {
  it('plans a single create when there is no original', () => {
    const plan = planRouteCommands(null, original)
    expect(plan).toEqual([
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
    expect(planRouteCommands(original, { ...original })).toEqual([])
  })

  it('plans only a describe when name and driver changed', () => {
    const plan = planRouteCommands(
      original,
      { ...original, name: 'Rota Sul 2', driver_id: DRIVER_B },
      newEventId,
    )
    expect(plan).toEqual([
      { kind: 'describe', payload: { id: ROUTE_ID, name: 'Rota Sul 2', driver_id: DRIVER_B } },
    ])
  })

  it('sends an explicit null to clear the substitute driver', () => {
    const withSubstitute = { ...original, substitute_driver_id: DRIVER_B }
    const plan = planRouteCommands(withSubstitute, {
      ...withSubstitute,
      substitute_driver_id: null,
    })
    expect(plan).toEqual([
      { kind: 'describe', payload: { id: ROUTE_ID, substitute_driver_id: null } },
    ])
  })

  it('plans a compose with the full target set when localities changed', () => {
    const plan = planRouteCommands(
      original,
      { ...original, locality_ids: [LOC_A, LOC_B] },
      newEventId,
    )
    expect(plan).toEqual([
      {
        kind: 'compose-localities',
        payload: { id: EVENT, route_id: ROUTE_ID, locality_ids: [LOC_A, LOC_B] },
      },
    ])
  })

  it('treats locality order as irrelevant — same set, no compose', () => {
    const base = { ...original, locality_ids: [LOC_A, LOC_B] }
    expect(planRouteCommands(base, { ...base, locality_ids: [LOC_B, LOC_A] })).toEqual([])
  })

  it('plans a configure-quality when a test changed, carrying the full set', () => {
    const tests = [
      { type: 'temperature' as const, enabled: true, evidence: 'video' as const },
      { type: 'alizarol' as const, enabled: false, evidence: 'none' as const },
      { type: 'ph' as const, enabled: false, evidence: 'none' as const },
    ]
    const plan = planRouteCommands(original, { ...original, tests }, newEventId)
    expect(plan).toEqual([
      { kind: 'configure-quality', payload: { id: EVENT, route_id: ROUTE_ID, tests } },
    ])
  })

  it('keeps the stable order describe -> compose -> configure on a combined edit', () => {
    const plan = planRouteCommands(
      original,
      {
        ...original,
        name: 'Rota Nova',
        locality_ids: [LOC_B],
        tests: [
          { type: 'temperature', enabled: false, evidence: 'none' },
          { type: 'alizarol', enabled: false, evidence: 'none' },
          { type: 'ph', enabled: false, evidence: 'none' },
        ],
      },
      newEventId,
    )
    expect(plan.map((intent) => intent.kind)).toEqual([
      'describe',
      'compose-localities',
      'configure-quality',
    ])
  })
})
