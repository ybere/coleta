import { z } from 'zod'
import { uuidV7 } from './ids'

/** Per-command write result (offline-aware): accepted | accepted-with-flag | duplicate | rejected. */
export const commandResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('accepted'), id: uuidV7 }),
  z.object({
    status: z.literal('accepted-with-flag'),
    id: uuidV7,
    flags: z.array(z.string()).nonempty(),
  }),
  z.object({ status: z.literal('duplicate'), id: uuidV7 }),
  z.object({ status: z.literal('rejected'), id: uuidV7, reason: z.string().min(1) }),
])
export type CommandResult = z.infer<typeof commandResult>
