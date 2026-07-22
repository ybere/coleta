import { role, uuidV7 } from '@coleta/contracts'
import { z } from 'zod'
import { defineToken } from '../../auth/token-service'

/**
 * The auth module owns the shape of its own token — the token service does not, and must not: it signs
 * payloads it knows nothing about, which is what lets any other module mint a token of its own without
 * touching a shared file.
 *
 * 15 minutes is the window in which a revoked session can still act. Revocation is checked when a NEW
 * access token is minted (the database is consulted there and nowhere else), so this TTL is the price of
 * not hitting the database on every request. See ADR-0004.
 */
export const ACCESS_TOKEN_TTL_SECONDS = 900

export const accessToken = defineToken({
  kind: 'access',
  ttlSeconds: ACCESS_TOKEN_TTL_SECONDS,
  /**
   * Validated on the way out of `decode`, not cast. A signed token missing `company_id` is refused at the
   * guard instead of becoming an `undefined` that reaches a query.
   */
  payload: z.object({
    session_id: uuidV7,
    user_id: uuidV7,
    company_id: uuidV7,
    roles: z.array(role),
  }),
})

export type AccessClaims = z.infer<typeof accessToken.payload>
