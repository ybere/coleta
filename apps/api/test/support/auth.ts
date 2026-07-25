import type { Jwk, JwkSet } from '../../src/auth/token-service'

/**
 * Ed25519 keys generated once and checked in. Tests must be reproducible, and a key generated per run
 * would make a signature failure impossible to replay. These sign nothing outside the test suite.
 */
export const K1: Jwk = {
  kid: 'test-k1',
  kty: 'OKP',
  crv: 'Ed25519',
  x: '7EavbEgyC9iZsA8f0mP3_NnruPWNOYcgMrD1Q1HGySU',
  d: 'WAjSSjxP7mk2sBpFjOYPkXp0h8eONdvK4lsQOScj7Tw',
}

export const K2: Jwk = {
  kid: 'test-k2',
  kty: 'OKP',
  crv: 'Ed25519',
  x: 'PoJBWkmhalPLI59VMy4pcaw6F5GoDIS1e1BGFxzS89U',
  d: '0xr5yYE91INUxZF2y22q0T9DvcxU5JOuga4SbAm5B5k',
}

/**
 * Deliberately carries K1's `kid` with different key material. A token it signs is addressed to a key the
 * app HAS, so rejecting it proves the signature is checked — not merely that the kid was found.
 */
const IMPOSTOR: Jwk = {
  kid: 'test-k1',
  kty: 'OKP',
  crv: 'Ed25519',
  x: '_kAAWn8uoX7P-lcRFlyYLIFrC4PTfWEXRamT0baR6sc',
  d: 'SEwBvAqJ-vSaoQf3SLOIJuz_X-FcDx6qsJ4IBHDpe4A',
}

export const TEST_JWKS: JwkSet = { keys: [K1, K2] }
export const IMPOSTOR_JWKS: JwkSet = { keys: [IMPOSTOR] }
export const TEST_ACTIVE_KID = K1.kid
export const ROTATED_KID = K2.kid

/** The root of the HMAC pepper — a shared secret, unrelated to the signing keys. */
export const TEST_HASH_SECRET = 'a-secret-long-enough-for-the-pepper-0123456789'

/** Spread into `buildApp`: the three values it needs to construct both auth primitives. */
export const AUTH_FIXTURE = {
  jwtKeys: TEST_JWKS,
  activeKid: TEST_ACTIVE_KID,
  hashSecret: TEST_HASH_SECRET,
}
