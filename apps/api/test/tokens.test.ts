import { describe, expect, it } from 'vitest'
import { ACCESS_TOKEN_TTL_SECONDS, createTokens } from '../src/auth/tokens'

const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'
const tokens = createTokens(SECRET)
const NOW = new Date('2026-07-12T12:00:00Z')

const CLAIMS = {
  session_id: '01890a5d-ac96-774b-bcce-b302099a8001',
  user_id: '01890a5d-ac96-774b-bcce-b302099a8002',
  company_id: '01890a5d-ac96-774b-bcce-b302099a8003',
  roles: ['admin' as const],
}

describe('session tokens', () => {
  it('mints a high-entropy token and its hash', () => {
    const { token, hash } = tokens.newSessionToken()
    expect(token.length).toBeGreaterThanOrEqual(32)
    expect(hash).not.toBe(token)
  })

  it('never mints the same token twice', () => {
    expect(tokens.newSessionToken().token).not.toBe(tokens.newSessionToken().token)
  })

  it('hashes deterministically, so a presented token can be looked up', () => {
    const { token, hash } = tokens.newSessionToken()
    expect(tokens.hashToken(token)).toBe(hash)
  })

  it('produces a different hash under a different secret — the hash is peppered', () => {
    const other = createTokens('a-completely-different-secret-0123456789abcd')
    const { token, hash } = tokens.newSessionToken()
    expect(other.hashToken(token)).not.toBe(hash)
  })
})

describe('otp codes', () => {
  it('mints exactly 6 digits', () => {
    for (let i = 0; i < 50; i++) {
      expect(tokens.newOtpCode().code).toMatch(/^\d{6}$/)
    }
  })

  it('hashes the code so a leaked dump cannot be brute-forced without the secret', () => {
    const { code, hash } = tokens.newOtpCode()
    expect(hash).not.toContain(code)
    expect(tokens.hashToken(code)).toBe(hash)
  })
})

describe('access tokens', () => {
  it('round-trips the claims', async () => {
    const jwt = await tokens.signAccessToken(CLAIMS, NOW)
    // The clock is ALWAYS injected: verifying "now" against a fixed NOW would silently start
    // failing 15 minutes after the date in the fixture.
    const verified = await tokens.verifyAccessToken(jwt, NOW)
    expect(verified).toEqual(CLAIMS)
  })

  it('expires after the TTL', async () => {
    const jwt = await tokens.signAccessToken(CLAIMS, NOW)
    const afterExpiry = new Date(NOW.getTime() + (ACCESS_TOKEN_TTL_SECONDS + 60) * 1000)
    expect(await tokens.verifyAccessToken(jwt, afterExpiry)).toBeNull()
  })

  it('is still valid just before the TTL', async () => {
    const jwt = await tokens.signAccessToken(CLAIMS, NOW)
    const justBefore = new Date(NOW.getTime() + (ACCESS_TOKEN_TTL_SECONDS - 60) * 1000)
    expect(await tokens.verifyAccessToken(jwt, justBefore)).toEqual(CLAIMS)
  })

  it('rejects a token signed with another secret', async () => {
    const attacker = createTokens('an-attackers-secret-0123456789abcdefghijkl')
    const forged = await attacker.signAccessToken(CLAIMS, NOW)
    expect(await tokens.verifyAccessToken(forged, NOW)).toBeNull()
  })

  it('rejects a tampered token', async () => {
    const jwt = await tokens.signAccessToken(CLAIMS, NOW)
    expect(await tokens.verifyAccessToken(`${jwt}x`, NOW)).toBeNull()
  })

  it('rejects garbage instead of throwing', async () => {
    expect(await tokens.verifyAccessToken('not-a-jwt', NOW)).toBeNull()
  })
})
