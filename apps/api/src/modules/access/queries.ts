import type { MemberDetail, MembersQuery, MembersResult, Role } from '@coleta/contracts'
import { and, asc, count, desc, eq, gt, ilike, or, type SQL } from 'drizzle-orm'
import type { Db } from '../catalog/repository'
import { invites, memberships, users } from '../identity/schema'

/**
 * Reads for screens 18 and 20.
 *
 * `members` merges two aggregates into one roster, ordered as the contract fixes it: pending invites
 * first (most recent first), then active memberships A-Z, then inactive A-Z. `active_total` counts ONLY
 * active memberships and is a field of its own — the envelope never carries a result total.
 *
 * Every query that means "pending" also filters `expires_at > now` — expiry is LAZY (nothing sweeps
 * the table), so the filter is what makes an expired invite actually stop existing for the UI.
 */
export function accessQueries(db: Db, now: () => Date) {
  return {
    async members(companyId: string, q: MembersQuery): Promise<MembersResult> {
      const at = now()
      const limit = q.limit ?? 50
      const search = q.search?.trim()

      const wantsInvites = !q.status || q.status === 'pending_invite'
      const wantsMemberships = !q.status || q.status === 'active' || q.status === 'inactive'

      const inviteRows = wantsInvites
        ? await db
            .select()
            .from(invites)
            .where(
              and(
                eq(invites.companyId, companyId),
                eq(invites.status, 'pending'),
                gt(invites.expiresAt, at),
                search ? ilike(invites.name, `%${search}%`) : undefined,
              ),
            )
            .orderBy(desc(invites.sentAt))
        : []

      const membershipFilters: (SQL | undefined)[] = [eq(memberships.companyId, companyId)]
      if (q.status === 'active') membershipFilters.push(eq(memberships.active, true))
      if (q.status === 'inactive') membershipFilters.push(eq(memberships.active, false))
      if (search) {
        membershipFilters.push(
          or(ilike(users.name, `%${search}%`), ilike(users.phoneNumber, `%${search}%`)),
        )
      }

      const membershipRows = wantsMemberships
        ? await db
            .select({
              membership_id: memberships.id,
              user_id: memberships.userId,
              name: users.name,
              country_code: users.phoneCountryCode,
              number: users.phoneNumber,
              roles: memberships.roles,
              active: memberships.active,
            })
            .from(memberships)
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(and(...membershipFilters))
            .orderBy(desc(memberships.active), asc(users.name))
        : []

      const items: MembersResult['items'] = [
        ...inviteRows
          .filter((i) => !q.role || (i.roles as Role[]).includes(q.role))
          .map((i) => ({
            type: 'invite' as const,
            invite_id: i.id,
            name: i.name ?? '',
            phone: { country_code: i.phoneCountryCode, number: i.phoneNumber },
            roles: i.roles as Role[],
            status: 'pending' as const,
          })),
        ...membershipRows
          .filter((m) => !q.role || (m.roles as Role[]).includes(q.role))
          .map((m) => ({
            type: 'membership' as const,
            membership_id: m.membership_id,
            user_id: m.user_id,
            name: m.name,
            phone: { country_code: m.country_code, number: m.number },
            roles: m.roles as Role[],
            status: (m.active ? 'active' : 'inactive') as 'active' | 'inactive',
          })),
      ]

      const totalRows = await db
        .select({ value: count() })
        .from(memberships)
        .where(and(eq(memberships.companyId, companyId), eq(memberships.active, true)))
      const active_total = totalRows[0]?.value ?? 0

      // The roster of one dairy is small; a page is the whole list. `next_cursor` stays in the envelope
      // because the contract promises it, and the day a company outgrows one page nothing else moves.
      return { items: items.slice(0, limit), next_cursor: null, active_total }
    },

    async member(companyId: string, membershipId: string): Promise<MemberDetail | null> {
      const at = now()
      const [row] = await db
        .select({
          membership_id: memberships.id,
          user_id: memberships.userId,
          name: users.name,
          country_code: users.phoneCountryCode,
          number: users.phoneNumber,
          roles: memberships.roles,
          active: memberships.active,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.id, membershipId), eq(memberships.companyId, companyId)))
        .limit(1)
      if (!row) return null

      const [pending] = await db
        .select({ invite_id: invites.id, sent_at: invites.sentAt, expires_at: invites.expiresAt })
        .from(invites)
        .where(
          and(
            eq(invites.companyId, companyId),
            eq(invites.status, 'pending'),
            gt(invites.expiresAt, at),
            eq(invites.phoneCountryCode, row.country_code),
            eq(invites.phoneNumber, row.number),
          ),
        )
        .limit(1)

      return {
        type: 'membership',
        membership_id: row.membership_id,
        user_id: row.user_id,
        name: row.name,
        phone: { country_code: row.country_code, number: row.number },
        roles: row.roles as Role[],
        status: row.active ? 'active' : 'inactive',
        pending_invite: pending
          ? {
              invite_id: pending.invite_id,
              sent_at: pending.sent_at.toISOString(),
              expires_at: pending.expires_at.toISOString(),
            }
          : null,
      }
    },
  }
}

export type AccessQueries = ReturnType<typeof accessQueries>
