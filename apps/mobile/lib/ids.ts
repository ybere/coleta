/**
 * Generate a UUIDv7 (48-bit Unix-millis prefix + random tail) compatible with
 * the `@coleta/contracts` UUID_V7_RE: version nibble `7`, variant `8|9|a|b`.
 */
export { v7 as uuidv7 } from 'uuid'
