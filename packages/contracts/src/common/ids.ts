import { z } from 'zod'

/** UUIDv7 layout: version nibble `7`, variant `8|9|a|b`. */
export const UUID_V7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const uuidV7 = z.string().regex(UUID_V7_RE, 'must be a UUIDv7')
export type Uuid = z.infer<typeof uuidV7>
