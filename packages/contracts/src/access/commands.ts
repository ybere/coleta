import { z } from 'zod'
import { role } from '../auth/commands'
import { uuidV7 } from '../common/ids'
import { phone } from '../common/phone'

/**
 * The tenant is NEVER in the payload — it comes from the token. Zod strips unknown keys by default,
 * so a client that sends `company_id` has it silently discarded rather than honoured, which is the
 * behaviour we want: there is exactly one way to say which company you are acting in.
 */
export const createInvite = z.object({
  id: uuidV7,
  phone,
  name: z.string().min(1).optional(),
  roles: z.array(role).nonempty('an invite must grant at least one role'),
})
export type CreateInvite = z.infer<typeof createInvite>

/**
 * PUT /v1/access/members/{id}/roles — the COMPLETE desired set, not a delta: the UI confirms the
 * whole thing in one Save. Idempotent by construction, which is why it is a PUT.
 */
export const setMemberRoles = z.object({
  roles: z.array(role).nonempty('a membership must hold at least one role'),
})
export type SetMemberRoles = z.infer<typeof setMemberRoles>
