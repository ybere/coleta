import { describe, expect, it } from 'vitest'
import { applyComposeLocalities, diffVersions } from '../src'

describe('applyComposeLocalities', () => {
  it('returns null when the target equals the current set (any order)', () => {
    expect(applyComposeLocalities({ current: ['a', 'b'], target: ['b', 'a'] })).toBeNull()
  })

  it('computes added and removed against the current set', () => {
    const change = applyComposeLocalities({ current: ['a', 'b'], target: ['b', 'c'] })
    expect(change).toEqual({ added: ['c'], removed: ['a'], localityIds: ['b', 'c'] })
  })

  it('keeps the current order and appends new ids at the end', () => {
    const change = applyComposeLocalities({ current: ['a', 'b', 'c'], target: ['c', 'a', 'x'] })
    expect(change?.localityIds).toEqual(['a', 'c', 'x'])
  })

  it('dedupes the target', () => {
    const change = applyComposeLocalities({ current: [], target: ['a', 'a'] })
    expect(change).toEqual({ added: ['a'], removed: [], localityIds: ['a'] })
  })
})

describe('diffVersions', () => {
  it('a version without predecessor is the init entry', () => {
    expect(diffVersions(null, ['a'])).toEqual([{ type: 'init' }])
  })

  it('emits one add per entered id and one remove per left id', () => {
    expect(diffVersions(['a', 'b'], ['b', 'c', 'd'])).toEqual([
      { type: 'add', localityId: 'c' },
      { type: 'add', localityId: 'd' },
      { type: 'remove', localityId: 'a' },
    ])
  })
})
