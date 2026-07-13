import { randomBytes } from 'node:crypto'

/**
 * UUIDv7 (RFC 9562): 48-bit unix-ms timestamp, then random. Every id the SERVER generates goes through
 * here — the contracts validate response ids as UUIDv7, so `randomUUID()` (v4) would fail response
 * serialization the first time a service answers with an id it created. Time-ordered ids also keep
 * index pages append-mostly, which is a small free win.
 *
 * `now` is a parameter, like everywhere else: no `Date.now()` inside domain logic.
 */
export function newUuidV7(now: Date): string {
  const bytes = randomBytes(16)
  const ms = BigInt(now.getTime())
  bytes[0] = Number((ms >> 40n) & 0xffn)
  bytes[1] = Number((ms >> 32n) & 0xffn)
  bytes[2] = Number((ms >> 24n) & 0xffn)
  bytes[3] = Number((ms >> 16n) & 0xffn)
  bytes[4] = Number((ms >> 8n) & 0xffn)
  bytes[5] = Number(ms & 0xffn)
  // Locals keep the read type-safe under `noUncheckedIndexedAccess`; a 16-byte buffer always has these.
  const versionByte = bytes[6] ?? 0
  const variantByte = bytes[8] ?? 0
  bytes[6] = (versionByte & 0x0f) | 0x70 // version 7
  bytes[8] = (variantByte & 0x3f) | 0x80 // variant 10xx
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
