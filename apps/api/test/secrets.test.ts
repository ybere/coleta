import { describe, expect, it } from 'vitest'
import { createSecrets } from '../src/auth/secrets'

const SECRET = 'a-secret-long-enough-for-the-pepper-0123456789'
const secrets = createSecrets(SECRET)

describe('session tokens', () => {
  it('mints a high-entropy token and its hash', () => {
    const { token, hash } = secrets.newSessionToken()
    expect(token.length).toBeGreaterThanOrEqual(32)
    expect(hash).not.toBe(token)
  })

  it('never mints the same token twice', () => {
    expect(secrets.newSessionToken().token).not.toBe(secrets.newSessionToken().token)
  })

  it('hashes deterministically, so a presented token can be looked up', () => {
    const { token, hash } = secrets.newSessionToken()
    expect(secrets.hashToken(token)).toBe(hash)
  })

  it('produces a different hash under a different secret — the hash is peppered', () => {
    const other = createSecrets('a-completely-different-secret-0123456789abcd')
    const { token, hash } = secrets.newSessionToken()
    expect(other.hashToken(token)).not.toBe(hash)
  })
})

describe('otp codes', () => {
  it('mints exactly 6 digits', () => {
    for (let i = 0; i < 50; i++) {
      expect(secrets.newOtpCode().code).toMatch(/^\d{6}$/)
    }
  })

  it('hashes the code so a leaked dump cannot be brute-forced without the secret', () => {
    const { code, hash } = secrets.newOtpCode()
    expect(hash).not.toContain(code)
    expect(secrets.hashToken(code)).toBe(hash)
  })
})
