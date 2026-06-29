import { describe, expect, it } from 'vitest'
import {
  catalogCommands,
  createLocality,
  createProducer,
  describeProducer,
  localitiesQuery,
  localityDetail,
  localityListItem,
  moveProducer,
  producerDetail,
  producerListItem,
  producersQuery,
  producersResult,
  setLocalityActive,
  setProducerActive,
} from '../src'

const V7 = '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5a6b'
const V7B = '018f3e2a-7c3a-7b4e-89ab-2c2d3e4f5a6c'

describe('catalog commands', () => {
  it('create-producer requires name and locality_id; active defaults true', () => {
    expect(createProducer.safeParse({ id: V7, name: 'Sítio', locality_id: V7B }).success).toBe(true)
    expect(createProducer.parse({ id: V7, name: 'Sítio', locality_id: V7B }).active).toBe(true)
    expect(createProducer.safeParse({ id: V7, locality_id: V7B }).success).toBe(false) // no name
    expect(createProducer.safeParse({ id: V7, name: 'Sítio' }).success).toBe(false) // no locality_id
  })
  it('describe-producer: name optional but non-empty when present', () => {
    expect(describeProducer.safeParse({ id: V7 }).success).toBe(true)
    expect(describeProducer.safeParse({ id: V7, name: '' }).success).toBe(false)
    expect(describeProducer.safeParse({ id: V7, name: 'New' }).success).toBe(true)
  })
  it('move-producer needs event id + producer_id + to_locality_id', () => {
    expect(moveProducer.safeParse({ id: V7, producer_id: V7B, to_locality_id: V7 }).success).toBe(
      true,
    )
    expect(moveProducer.safeParse({ id: V7, producer_id: V7B }).success).toBe(false)
  })
  it('set-producer-active needs explicit boolean', () => {
    expect(setProducerActive.safeParse({ id: V7, producer_id: V7B, active: false }).success).toBe(
      true,
    )
    expect(setProducerActive.safeParse({ id: V7, producer_id: V7B }).success).toBe(false)
  })
  it('create-locality requires name; coords optional and range-checked', () => {
    expect(createLocality.safeParse({ id: V7, name: 'Vale' }).success).toBe(true)
    expect(createLocality.safeParse({ id: V7, name: 'Vale', lat: 10, lng: -40 }).success).toBe(true)
    expect(createLocality.safeParse({ id: V7, name: 'Vale', lat: 999 }).success).toBe(false)
    expect(createLocality.safeParse({ id: V7 }).success).toBe(false)
  })
  it('set-locality-active needs event id + locality_id + boolean', () => {
    expect(setLocalityActive.safeParse({ id: V7, locality_id: V7B, active: false }).success).toBe(
      true,
    )
  })
  it('catalogCommands registry maps all 7 action strings to schemas', () => {
    expect(Object.keys(catalogCommands).sort()).toEqual([
      'catalog/create-locality',
      'catalog/create-producer',
      'catalog/describe-locality',
      'catalog/describe-producer',
      'catalog/move-producer',
      'catalog/set-locality-active',
      'catalog/set-producer-active',
    ])
  })
})

describe('catalog queries & DTOs', () => {
  it('producersQuery: search/locality_id/active/unlinked optional; active parses "false" -> false', () => {
    expect(producersQuery.parse({ active: 'false' }).active).toBe(false)
    expect(producersQuery.parse({ active: 'true' }).active).toBe(true)
    expect(producersQuery.parse({}).search).toBeUndefined()
    expect(producersQuery.safeParse({ active: 'maybe' }).success).toBe(false)
  })
  it('producerListItem nests locality {id,name}', () => {
    const item = producerListItem.parse({
      producer_id: V7,
      name: 'P',
      locality: { id: V7B, name: 'L' },
      active: true,
    })
    expect(item.locality.name).toBe('L')
  })
  it('producersResult has items + next_cursor + active_total and NO total', () => {
    const r = producersResult.parse({ items: [], next_cursor: null, active_total: 0 })
    expect(r.active_total).toBe(0)
    expect(Object.keys(producersResult.shape).sort()).toEqual([
      'active_total',
      'items',
      'next_cursor',
    ])
  })
  it('producerDetail exposes locality_id + locality_name + optional phone', () => {
    expect(
      producerDetail.safeParse({
        producer_id: V7,
        name: 'P',
        locality_id: V7B,
        locality_name: 'L',
        active: true,
      }).success,
    ).toBe(true)
  })
  it('localitiesQuery include_count optional; localityListItem producers_count optional', () => {
    expect(localitiesQuery.parse({ include_count: 'true' }).include_count).toBe(true)
    expect(localityListItem.safeParse({ locality_id: V7, name: 'L' }).success).toBe(true)
    expect(
      localityListItem.parse({ locality_id: V7, name: 'L', producers_count: 3 }).producers_count,
    ).toBe(3)
  })
  it('localityDetail has linked_producers[] and optional coords', () => {
    const d = localityDetail.parse({
      locality_id: V7,
      name: 'L',
      linked_producers: [{ producer_id: V7B, name: 'P' }],
    })
    expect(d.linked_producers[0]?.name).toBe('P')
    expect(d.lat).toBeUndefined()
  })
})
