import { uuidV7 } from '@coleta/contracts'
import { describe, expect, it } from 'vitest'
import { newUuidV7 } from '../src/lib/ids'

const NOW = new Date('2026-07-12T12:00:00Z')

describe('newUuidV7', () => {
  it('produces an id the contracts accept as a UUIDv7', () => {
    // The route serializer validates response ids against the contracts' uuidV7 — an id this
    // helper mints MUST parse, or every response carrying a server-generated id 500s.
    expect(uuidV7.safeParse(newUuidV7(NOW)).success).toBe(true)
  })

  it('never mints the same id twice', () => {
    expect(newUuidV7(NOW)).not.toBe(newUuidV7(NOW))
  })

  it('orders by time — a later clock sorts lexicographically after an earlier one', () => {
    const earlier = newUuidV7(NOW)
    const later = newUuidV7(new Date(NOW.getTime() + 60_000))
    expect(later > earlier).toBe(true)
  })
})
