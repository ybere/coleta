import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'
import type { z } from 'zod'

/**
 * Signs and verifies JWTs, and knows nothing else — no database, no Fastify, no environment, and above all
 * no domain. It is handed a set of keys and a payload description; what a token MEANS is the caller's.
 *
 * Two properties make it worth its own module:
 *
 * - **Rotation.** Every token names its signing key in the `kid` header, so the set may hold several keys
 *   at once. Retiring one is: add the new key, move the active kid, drop the old key after the longest TTL
 *   has passed. Without a `kid`, changing the key invalidates every token in flight at the same instant.
 * - **`kind`.** Every token carries the purpose it was minted for, and decoding checks it. A token issued
 *   for one use cannot be spent on another even though both are signed by the same key.
 *
 * Ed25519 is the one algorithm, for the whole system. It is asymmetric, so verifying a token confers no
 * power to mint one — a separation HS256 could not express.
 */
export const JWT_ALG = 'EdDSA'

/** An Ed25519 private key in JWK form (RFC 8037). `d` is the private scalar; the public key is derived. */
export interface Jwk {
  kid: string
  kty: 'OKP'
  crv: 'Ed25519'
  x: string
  d: string
}

export interface JwkSet {
  keys: Jwk[]
}

export interface TokenType<S extends z.ZodType> {
  /** Written into every token of this type and required back on decode. */
  kind: string
  ttlSeconds: number
  payload: S
}

/**
 * Declared by the domain that owns the token, not here — that is what keeps this module free of any
 * domain type. Exists only to infer `S` at the call site.
 */
export function defineToken<S extends z.ZodType>(type: TokenType<S>): TokenType<S> {
  return type
}

export function createTokenService(jwks: JwkSet, activeKid: string) {
  const keys = new Map<string, { sign: KeyObject; verify: KeyObject }>()
  for (const jwk of jwks.keys) {
    if (keys.has(jwk.kid)) {
      throw new Error(
        `Duplicate key id in the JWK set: '${jwk.kid}' — key lookup would be ambiguous`,
      )
    }
    // Synchronous, which is why building this service needs no await and buildApp stays sync.
    // The public half is the same JWK without `d` — kept explicit so a private scalar never reaches a
    // verify-only key object.
    const { d: _private, ...publicJwk } = jwk
    keys.set(jwk.kid, {
      sign: createPrivateKey({ key: jwk, format: 'jwk' }),
      verify: createPublicKey({ key: publicJwk, format: 'jwk' }),
    })
  }

  const active = keys.get(activeKid)
  if (!active) {
    const known = [...keys.keys()].join(', ') || 'none'
    throw new Error(`Active key id '${activeKid}' is not in the JWK set (present: ${known})`)
  }

  return {
    encode<S extends z.ZodType>(
      type: TokenType<S>,
      payload: z.infer<S>,
      now: Date,
    ): Promise<string> {
      const issuedAt = Math.floor(now.getTime() / 1000)
      return new SignJWT({ ...(payload as Record<string, unknown>), kind: type.kind })
        .setProtectedHeader({ alg: JWT_ALG, kid: activeKid })
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + type.ttlSeconds)
        .sign(active.sign)
    },

    /**
     * Transparent: the caller never mentions a key. The `kid` is read off the header and resolved here.
     *
     * Returns null on ANY failure — unknown key, bad signature, expired, wrong kind, payload off-schema,
     * malformed. A guard wants a yes or a no, and every one of those is a no.
     */
    async decode<S extends z.ZodType>(
      type: TokenType<S>,
      token: string,
      now: Date = new Date(),
    ): Promise<z.infer<S> | null> {
      try {
        const { payload } = await jwtVerify(
          token,
          async (header) => {
            const key = keys.get(header.kid ?? '')
            if (!key) throw new Error(`unknown key id: ${header.kid}`)
            return key.verify
          },
          // Pinned. Without this, a token could nominate its own algorithm — including 'none'.
          { algorithms: [JWT_ALG], currentDate: now },
        )

        if (payload.kind !== type.kind) return null
        // Validated, not cast: a signed token with claims missing must fail HERE, not three frames later.
        // The schema is an object schema, so `iat`, `exp` and `kind` are stripped from what comes back.
        const parsed = type.payload.safeParse(payload)
        return parsed.success ? parsed.data : null
      } catch {
        return null
      }
    },
  }
}

export type TokenService = ReturnType<typeof createTokenService>
