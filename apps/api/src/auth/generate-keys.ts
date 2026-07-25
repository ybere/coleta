import { generateKeyPairSync } from 'node:crypto'
import { fileURLToPath } from 'node:url'

/**
 * Mints an Ed25519 signing key and prints it as a JWK Set entry, ready to paste into AUTH_JWT_KEYS.
 *
 * A CLI exists because nobody types a 32-byte scalar by hand — and the alternative, generating a key at
 * boot, would mean every restart invalidates every token in flight.
 *
 * Reads no environment, touches no database: it is a key generator, not a top-level app entry point.
 */
export function newSigningKey(kid: string) {
  const { privateKey } = generateKeyPairSync('ed25519')
  const jwk = privateKey.export({ format: 'jwk' })
  return { kid, kty: jwk.kty, crv: jwk.crv, x: jwk.x, d: jwk.d }
}

/** `YYYY-MM` — a key id should say WHEN, so an operator can tell the outgoing key from the incoming one. */
function defaultKid(now: Date): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
}

function main() {
  const kid = process.argv[2] ?? defaultKid(new Date())
  const key = newSigningKey(kid)

  console.log(`\nA new Ed25519 signing key, id '${kid}':\n`)
  console.log(JSON.stringify(key))
  console.log(`
To ROTATE, in three steps — nobody is logged out, because tokens name their key:

  1. Add this key to the AUTH_JWT_KEYS set, leaving the current one in place.
  2. Point AUTH_JWT_ACTIVE_KID at '${kid}' and restart. New tokens are signed by it;
     the ones already issued keep verifying against the old key.
  3. After 15 minutes (the access-token TTL) every old token has expired — remove
     the previous key from the set.

To BOOTSTRAP a fresh environment, use it as the whole set:

  AUTH_JWT_KEYS='{"keys":[${JSON.stringify(key)}]}'
  AUTH_JWT_ACTIVE_KID=${kid}
`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
