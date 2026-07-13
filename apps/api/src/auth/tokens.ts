import { createHmac, hkdfSync, randomBytes, randomInt } from 'node:crypto'
import type { Role } from '@coleta/contracts'
import { jwtVerify, SignJWT } from 'jose'

/**
 * The two credentials, minted and checked in one place. No database and no Fastify here — which is what
 * makes the security-critical part testable on its own.
 *
 * See ADR-0004. The short answer: the SESSION is opaque and stored hashed, so revoking it is a row
 * update; the ACCESS token is a signed JWT, so authenticating a request touches nothing. The database is
 * consulted when a new access token is minted — that is where a revoked session is caught.
 */
export const ACCESS_TOKEN_TTL_SECONDS = 900 // 15 minutes
export const SESSION_TTL_DAYS = 90

export interface AccessClaims {
  session_id: string
  user_id: string
  company_id: string
  roles: Role[]
}

/** The secret is passed in — this module never reads the environment (see CLAUDE.md). */
export function createTokens(secret: string) {
  /**
   * One env var, two DERIVED keys (HKDF): one signs JWTs, the other peppers stored hashes. The point is
   * domain separation — the JWT signing key can later move to its own env var (and rotate on its own
   * schedule) without invalidating every stored session and OTP hash, and no ciphertext of one use is
   * ever a valid input to the other.
   */
  const derive = (info: string): Buffer => Buffer.from(hkdfSync('sha256', secret, '', info, 32))
  const jwtKey = new Uint8Array(derive('coleta:jwt-signing'))
  const hashPepper = derive('coleta:stored-hash-pepper')

  /**
   * HMAC, not a bare hash. A session token is 256 bits of entropy and could not be brute-forced either
   * way — but an OTP code is 6 digits, and a plain SHA-256 of a million possibilities is cracked from a
   * leaked dump in milliseconds. Keying the hash with a server-secret-derived pepper makes the dump
   * alone worthless.
   */
  const hashToken = (value: string): string =>
    createHmac('sha256', hashPepper).update(value).digest('base64url')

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

    signAccessToken(claims: AccessClaims, now: Date): Promise<string> {
      const issuedAt = Math.floor(now.getTime() / 1000)
      return new SignJWT({ ...claims })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + ACCESS_TOKEN_TTL_SECONDS)
        .sign(jwtKey)
    },

    /** Returns null on ANY failure — expired, forged, tampered, malformed. A guard wants a yes or a no. */
    async verifyAccessToken(token: string, now: Date = new Date()): Promise<AccessClaims | null> {
      try {
        const { payload } = await jwtVerify(token, jwtKey, {
          algorithms: ['HS256'],
          currentDate: now,
        })
        return {
          session_id: payload.session_id as string,
          user_id: payload.user_id as string,
          company_id: payload.company_id as string,
          roles: payload.roles as Role[],
        }
      } catch {
        return null
      }
    },
  }
}

export type Tokens = ReturnType<typeof createTokens>
