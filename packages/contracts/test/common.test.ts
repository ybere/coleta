import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { commandResult, cursorParams, paginated, uuidV7 } from '../src'

const V7 = '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5a6b'
const V4 = '550e8400-e29b-41d4-a716-446655440000'

describe('uuidV7', () => {
  it('accepts a valid v7 uuid', () => {
    expect(uuidV7.safeParse(V7).success).toBe(true)
  })
  it('rejects a v4 uuid (wrong version nibble)', () => {
    expect(uuidV7.safeParse(V4).success).toBe(false)
  })
  it('rejects a non-uuid string', () => {
    expect(uuidV7.safeParse('nope').success).toBe(false)
  })
})

describe('paginated', () => {
  const page = paginated(z.object({ id: uuidV7 }))
  it('accepts items + null next_cursor', () => {
    const parsed = page.parse({ items: [{ id: V7 }], next_cursor: null })
    expect(parsed.next_cursor).toBeNull()
    expect(parsed.items).toHaveLength(1)
  })
  it('has NO total field in the schema (convention 6)', () => {
    expect(Object.keys(page.shape)).toEqual(['items', 'next_cursor'])
  })
})

describe('cursorParams', () => {
  it('coerces a numeric string limit and allows omission', () => {
    expect(cursorParams.parse({ limit: '50' }).limit).toBe(50)
    expect(cursorParams.parse({}).cursor).toBeUndefined()
  })
})

describe('commandResult', () => {
  it('parses all four states', () => {
    expect(commandResult.parse({ status: 'accepted', id: V7 }).status).toBe('accepted')
    expect(
      commandResult.parse({ status: 'accepted-with-flag', id: V7, flags: ['geo'] }).status,
    ).toBe('accepted-with-flag')
    expect(commandResult.parse({ status: 'duplicate', id: V7 }).status).toBe('duplicate')
    expect(commandResult.parse({ status: 'rejected', id: V7, reason: 'bad' }).status).toBe(
      'rejected',
    )
  })
  it('rejects an unknown status', () => {
    expect(commandResult.safeParse({ status: 'weird', id: V7 }).success).toBe(false)
  })
})
