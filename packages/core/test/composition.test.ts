import { describe, expect, it } from 'vitest'
import {
  applyCreateProducer,
  applyMoveProducer,
  applySetProducerActive,
  genesisVersion,
} from '../src'

describe('genesisVersion', () => {
  it('creates an empty v1 composition', () => {
    expect(genesisVersion('L1')).toEqual({ localityId: 'L1', memberIds: [], reason: 'genesis' })
  })
})

describe('applyCreateProducer', () => {
  it('active producer enters the destination composition -> one version', () => {
    const r = applyCreateProducer({
      destination: { localityId: 'L1', memberIds: ['p0'] },
      producerId: 'p1',
      active: true,
    })
    expect(r).toEqual([{ localityId: 'L1', memberIds: ['p0', 'p1'], reason: 'create-producer' }])
  })
  it('inactive producer does not enter -> no version', () => {
    expect(
      applyCreateProducer({
        destination: { localityId: 'L1', memberIds: [] },
        producerId: 'p1',
        active: false,
      }),
    ).toEqual([])
  })
})

describe('applySetProducerActive', () => {
  it('activating an inactive producer adds it -> version', () => {
    expect(
      applySetProducerActive({
        locality: { localityId: 'L1', memberIds: [] },
        producerId: 'p1',
        active: true,
        currentlyActive: false,
      }),
    ).toEqual([{ localityId: 'L1', memberIds: ['p1'], reason: 'set-active' }])
  })
  it('deactivating an active producer removes it -> version', () => {
    expect(
      applySetProducerActive({
        locality: { localityId: 'L1', memberIds: ['p1', 'p2'] },
        producerId: 'p1',
        active: false,
        currentlyActive: true,
      }),
    ).toEqual([{ localityId: 'L1', memberIds: ['p2'], reason: 'set-active' }])
  })
  it('no-op when target equals current -> no version', () => {
    expect(
      applySetProducerActive({
        locality: { localityId: 'L1', memberIds: ['p1'] },
        producerId: 'p1',
        active: true,
        currentlyActive: true,
      }),
    ).toEqual([])
  })
})

describe('applyMoveProducer', () => {
  it('moving an active producer yields move-out(A) + move-in(B)', () => {
    expect(
      applyMoveProducer({
        origin: { localityId: 'A', memberIds: ['p1', 'p2'] },
        destination: { localityId: 'B', memberIds: ['p3'] },
        producerId: 'p1',
        active: true,
      }),
    ).toEqual([
      { localityId: 'A', memberIds: ['p2'], reason: 'move-out' },
      { localityId: 'B', memberIds: ['p3', 'p1'], reason: 'move-in' },
    ])
  })
  it('moving an inactive producer changes no active set -> no version', () => {
    expect(
      applyMoveProducer({
        origin: { localityId: 'A', memberIds: [] },
        destination: { localityId: 'B', memberIds: [] },
        producerId: 'p1',
        active: false,
      }),
    ).toEqual([])
  })
})
