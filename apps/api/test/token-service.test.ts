import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createTokenService, defineToken, JWT_ALG } from '../src/auth/token-service'
import { IMPOSTOR_JWKS, K1, K2, ROTATED_KID, TEST_ACTIVE_KID, TEST_JWKS } from './support/auth'

// The clock is ALWAYS injected: verifying against a real "now" would silently start failing once the
// fixture's date is more than a TTL in the past.
const NOW = new Date('2026-07-12T12:00:00Z')
const TTL = 900

const probe = defineToken({
  kind: 'probe',
  ttlSeconds: TTL,
  payload: z.object({ user_id: z.string(), roles: z.array(z.string()) }),
})

/** Same payload shape, different `kind` — the only thing that tells the two apart. */
const otherKind = defineToken({ kind: 'other', ttlSeconds: TTL, payload: probe.payload })

/** Same `kind`, incompatible payload — used to forge a token that passes the kind check and fails Zod. */
const sameKindLoosePayload = defineToken({
  kind: 'probe',
  ttlSeconds: TTL,
  payload: z.object({ nonsense: z.string() }),
})

const PAYLOAD = { user_id: '01890a5d-ac96-774b-bcce-b302099a8002', roles: ['admin'] }

const tokens = createTokenService(TEST_JWKS, TEST_ACTIVE_KID)
const headerOf = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[0] ?? '', 'base64url').toString())

describe('key set', () => {
  it('refuses to build when the active kid is not in the set — a boot failure, not a runtime one', () => {
    expect(() => createTokenService(TEST_JWKS, 'nonexistent')).toThrow(/nonexistent/)
  })

  it('refuses to build on a duplicated kid, which would make key lookup ambiguous', () => {
    const duplicated = { keys: [K1, K1] }
    expect(() => createTokenService(duplicated, TEST_ACTIVE_KID)).toThrow(/test-k1/)
  })

  it('refuses to build on an empty set', () => {
    expect(() => createTokenService({ keys: [] }, TEST_ACTIVE_KID)).toThrow()
  })
})

describe('encoding', () => {
  it('names the signing key in the protected header, so the verifier can find it', async () => {
    const jwt = await tokens.encode(probe, PAYLOAD, NOW)
    expect(headerOf(jwt)).toEqual({ alg: JWT_ALG, kid: TEST_ACTIVE_KID })
  })

  it('round-trips the payload', async () => {
    const jwt = await tokens.encode(probe, PAYLOAD, NOW)
    expect(await tokens.decode(probe, jwt, NOW)).toEqual(PAYLOAD)
  })

  it('hands back only the declared payload — the JWT machinery does not leak into it', async () => {
    const jwt = await tokens.encode(probe, PAYLOAD, NOW)
    const decoded = await tokens.decode(probe, jwt, NOW)
    expect(Object.keys(decoded ?? {}).sort()).toEqual(['roles', 'user_id'])
  })
})

describe('expiry', () => {
  it('is still valid just before the TTL', async () => {
    const jwt = await tokens.encode(probe, PAYLOAD, NOW)
    const justBefore = new Date(NOW.getTime() + (TTL - 60) * 1000)
    expect(await tokens.decode(probe, jwt, justBefore)).toEqual(PAYLOAD)
  })

  it('expires after the TTL declared by the token type', async () => {
    const jwt = await tokens.encode(probe, PAYLOAD, NOW)
    const afterExpiry = new Date(NOW.getTime() + (TTL + 60) * 1000)
    expect(await tokens.decode(probe, jwt, afterExpiry)).toBeNull()
  })
})

/**
 * The point of the whole design: a key can be retired without invalidating the tokens it already signed.
 * Rotation is "add the new key, move the active kid, drop the old one once the TTL has passed".
 */
describe('key rotation', () => {
  it('still verifies a token signed by a key that is no longer the active one', async () => {
    const signedByK1 = await tokens.encode(probe, PAYLOAD, NOW)
    const rotated = createTokenService(TEST_JWKS, ROTATED_KID)
    expect(await rotated.decode(probe, signedByK1, NOW)).toEqual(PAYLOAD)
  })

  it('signs with the new active key once rotated', async () => {
    const rotated = createTokenService(TEST_JWKS, ROTATED_KID)
    const jwt = await rotated.encode(probe, PAYLOAD, NOW)
    expect(headerOf(jwt).kid).toBe(ROTATED_KID)
  })

  it('rejects a token addressed to a key that has been dropped from the set', async () => {
    const jwt = await tokens.encode(probe, PAYLOAD, NOW)
    const withoutK1 = createTokenService({ keys: [K2] }, ROTATED_KID)
    expect(await withoutK1.decode(probe, jwt, NOW)).toBeNull()
  })
})

/** `kind` is what stops a token minted for one purpose from being spent on another. */
describe('kind', () => {
  it('rejects a token minted for a different kind', async () => {
    const jwt = await tokens.encode(otherKind, PAYLOAD, NOW)
    expect(await tokens.decode(probe, jwt, NOW)).toBeNull()
  })
})

describe('rejection', () => {
  it('rejects a payload that does not match the schema, instead of handing back a lying type', async () => {
    const jwt = await tokens.encode(sameKindLoosePayload, { nonsense: 'x' }, NOW)
    expect(await tokens.decode(probe, jwt, NOW)).toBeNull()
  })

  it('rejects a token signed by another key bearing a kid we know', async () => {
    const impostor = createTokenService(IMPOSTOR_JWKS, TEST_ACTIVE_KID)
    const forged = await impostor.encode(probe, PAYLOAD, NOW)
    expect(headerOf(forged).kid).toBe(TEST_ACTIVE_KID)
    expect(await tokens.decode(probe, forged, NOW)).toBeNull()
  })

  it('rejects an unsigned token — the accepted algorithm is pinned', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', kid: TEST_ACTIVE_KID })).toString(
      'base64url',
    )
    const body = Buffer.from(
      JSON.stringify({ ...PAYLOAD, kind: probe.kind, exp: 4_102_444_800 }),
    ).toString('base64url')
    expect(await tokens.decode(probe, `${header}.${body}.`, NOW)).toBeNull()
  })

  it('rejects a tampered token', async () => {
    const jwt = await tokens.encode(probe, PAYLOAD, NOW)
    expect(await tokens.decode(probe, `${jwt}x`, NOW)).toBeNull()
  })

  it('rejects garbage instead of throwing', async () => {
    expect(await tokens.decode(probe, 'not-a-jwt', NOW)).toBeNull()
  })
})
