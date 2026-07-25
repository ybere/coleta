import { z } from 'zod'
import { role } from '../auth/commands'
import { cursorParams } from '../common/envelope'
import { uuidV7 } from '../common/ids'
import { phoneValue } from '../common/phone'

export const memberStatus = z.enum(['active', 'inactive', 'pending_invite'])

/**
 * Invites and memberships share ONE list (screen 18), discriminated by `type` — they are different
 * aggregates that the admin thinks of as one roster.
 */
export const memberSummary = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('membership'),
    membership_id: uuidV7,
    user_id: uuidV7,
    name: z.string(),
    phone: phoneValue,
    roles: z.array(role),
    status: z.enum(['active', 'inactive']),
  }),
  z.object({
    type: z.literal('invite'),
    invite_id: uuidV7,
    name: z.string(),
    phone: phoneValue,
    roles: z.array(role),
    status: z.literal('pending'),
  }),
])
export type MemberSummary = z.infer<typeof memberSummary>

export const membersQuery = cursorParams.extend({
  search: z.string().optional(),
  role: role.optional(),
  status: memberStatus.optional(),
})
export type MembersQuery = z.infer<typeof membersQuery>

/**
 * `active_total` is a UI counter with product meaning, deliberately NOT pagination metadata — the
 * envelope never carries a result total (convention 6). Ordering is fixed by the contract: pending
 * invites first (most recent first), then active memberships A-Z, then inactive A-Z.
 */
export const membersResult = z.object({
  items: z.array(memberSummary),
  next_cursor: z.string().nullable(),
  active_total: z.number().int().nonnegative(),
})
export type MembersResult = z.infer<typeof membersResult>

/**
 * GET /v1/access/members/{id} — the membership id is a path param (common/params), not a query.
 * MemberDetail ⊃ MemberSummary: the list carries the summary, the detail screen gets the rich block.
 */
export const memberDetail = z.object({
  type: z.literal('membership'),
  membership_id: uuidV7,
  user_id: uuidV7,
  name: z.string(),
  phone: phoneValue,
  roles: z.array(role),
  status: z.enum(['active', 'inactive']),
  pending_invite: z
    .object({
      invite_id: uuidV7,
      sent_at: z.string(),
      expires_at: z.string(),
    })
    .nullable()
    .optional(),
})
export type MemberDetail = z.infer<typeof memberDetail>
