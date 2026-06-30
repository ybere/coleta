import { UUID_V7_RE } from '@coleta/contracts'
import { describe, expect, it } from 'vitest'
import { uuidv7 } from './ids'

describe('uuidv7', () => {
  it('produces a string matching the contracts UUIDv7 layout', () => {
    expect(uuidv7()).toMatch(UUID_V7_RE)
  })

  it('produces distinct ids on consecutive calls', () => {
    expect(uuidv7()).not.toBe(uuidv7())
  })
})
