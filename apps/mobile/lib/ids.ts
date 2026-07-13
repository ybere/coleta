/**
 * Generate a UUIDv7 (48-bit Unix-millis prefix + random tail) compatible with
 * the `@coleta/contracts` UUID_V7_RE: version nibble `7`, variant `8|9|a|b`.
 */
export function uuidv7(): string {
  const timestamp = Date.now()
  const bytes = new Uint8Array(16)

  // 48-bit big-endian timestamp.
  bytes[0] = Math.floor(timestamp / 2 ** 40) & 0xff
  bytes[1] = Math.floor(timestamp / 2 ** 32) & 0xff
  bytes[2] = Math.floor(timestamp / 2 ** 24) & 0xff
  bytes[3] = Math.floor(timestamp / 2 ** 16) & 0xff
  bytes[4] = Math.floor(timestamp / 2 ** 8) & 0xff
  bytes[5] = timestamp & 0xff

  // Random bits for the remaining 10 bytes.
  crypto.getRandomValues(bytes.subarray(6))

  // Version 7 in the high nibble of byte 6.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70
  // RFC 4122 variant in the two high bits of byte 8.
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
