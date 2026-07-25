import { createHmac, hkdfSync, randomBytes, randomInt } from 'node:crypto'

/**
 * Opaque secrets: the credentials that are stored, looked up by hash, and never decoded. No JWT here and
 * no domain either — session tokens, OTP codes and invite tokens are all "a random string plus the hash
 * we keep".
 *
 * This is deliberately NOT the token service. The pepper below and the JWT signing keys have opposite
 * rotation stories: a signing key can be retired the moment its last token expires (15 minutes), while
 * rotating this pepper would invalidate every session, OTP and invite already written to the database.
 * Tying them to one secret is what made the JWT key unrotatable.
 */
export const SESSION_TTL_DAYS = 90

/** The secret is passed in — this module never reads the environment (see CLAUDE.md). */
export function createSecrets(secret: string) {
  const pepper = Buffer.from(hkdfSync('sha256', secret, '', 'coleta:stored-hash-pepper', 32))

  /**
   * HMAC, not a bare hash. A session token is 256 bits of entropy and could not be brute-forced either
   * way — but an OTP code is 6 digits, and a plain SHA-256 of a million possibilities is cracked from a
   * leaked dump in milliseconds. Keying the hash with a server-secret-derived pepper makes the dump
   * alone worthless.
   */
  const hashToken = (value: string): string =>
    createHmac('sha256', pepper).update(value).digest('base64url')

  return {
    hashToken,

    newSessionToken(): { token: string; hash: string } {
      const token = randomBytes(32).toString('base64url')
      return { token, hash: hashToken(token) }
    },

    /** `randomInt` is the CSPRNG — `Math.random()` would make the code guessable. */
    newOtpCode(): { code: string; hash: string } {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      return { code, hash: hashToken(code) }
    },
  }
}

export type Secrets = ReturnType<typeof createSecrets>
