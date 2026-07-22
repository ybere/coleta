import { describe, expect, it } from 'vitest'
import {
  createRoute,
  patchRoute,
  routeChangelogItem,
  routeRosterQuery,
  setRouteLocalities,
  setRouteQuality,
} from '../src'

const ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const DRIVER = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const LOC = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'

const validCreate = {
  id: ID,
  name: 'Rota Sul',
  weekday: 'tuesday',
  driver_id: DRIVER,
  locality_ids: [LOC],
  quality: {
    tests: [
      { type: 'temperature', enabled: true, evidence: 'photo' },
      { type: 'alizarol', enabled: false, evidence: 'none' },
    ],
  },
}

describe('routes commands', () => {
  it('parses a valid create', () => {
    expect(createRoute.parse(validCreate)).toEqual(validCreate)
  })

  it('rejects an unknown weekday and an empty name', () => {
    expect(createRoute.safeParse({ ...validCreate, weekday: 'sunday' }).success).toBe(false)
    expect(createRoute.safeParse({ ...validCreate, name: '' }).success).toBe(false)
  })

  it('rejects duplicate quality test types', () => {
    const dup = {
      ...validCreate,
      quality: {
        tests: [
          { type: 'ph', enabled: true, evidence: 'none' },
          { type: 'ph', enabled: false, evidence: 'none' },
        ],
      },
    }
    expect(createRoute.safeParse(dup).success).toBe(false)
  })

  it('patch distinguishes absent from explicit-null substitute', () => {
    expect(patchRoute.parse({ name: 'Nova' })).toEqual({ name: 'Nova' })
    const cleared = patchRoute.parse({ substitute_driver_id: null })
    expect(cleared.substitute_driver_id).toBeNull()
  })

  it('patch carries NO route id — the route is named by the path', () => {
    expect('id' in patchRoute.parse({ id: ID, name: 'Nova' })).toBe(false)
  })

  it('the localities sub-resource carries the target set; quality carries the full test set', () => {
    expect(setRouteLocalities.parse({ locality_ids: [LOC] }).locality_ids).toEqual([LOC])
    expect(setRouteQuality.safeParse({ tests: [] }).success).toBe(true)
  })

  it('the quality sub-resource still refuses duplicate test types', () => {
    const dup = [
      { type: 'ph', enabled: true, evidence: 'none' },
      { type: 'ph', enabled: false, evidence: 'none' },
    ]
    expect(setRouteQuality.safeParse({ tests: dup }).success).toBe(false)
  })
})

describe('routes queries', () => {
  it('roster requires an ISO date, and no longer names the route', () => {
    expect(routeRosterQuery.safeParse({ date: '2026-07-16' }).success).toBe(true)
    expect(routeRosterQuery.safeParse({ date: '16/07/2026' }).success).toBe(false)
  })

  it('changelog item is structured — type + optional locality_name + date', () => {
    expect(
      routeChangelogItem.parse({
        type: 'add',
        locality_name: 'Vale',
        date: '2026-06-12T12:00:00.000Z',
      }),
    ).toBeTruthy()
    expect(
      routeChangelogItem.parse({ type: 'init', date: '2026-05-20T12:00:00.000Z' }),
    ).toBeTruthy()
    expect(routeChangelogItem.safeParse({ type: 'rename', date: 'x' }).success).toBe(false)
  })
})
