import type {
  MemberDetail,
  MemberSummary,
  MembersQuery,
  MembersResult,
  Role,
} from '@coleta/contracts'
import { and, asc, count, desc, eq, gt, ilike, or, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import type { Db } from '../catalog/repository'
import { invites, memberships, users } from '../identity/schema'

/**
 * The roster is two aggregates concatenated into one stable total order: pending invites first
 * (`sentAt DESC`), then memberships (`active DESC, name ASC`). Neither key is unique on its own, so the
 * entity id is appended as the tiebreaker — that is what makes keyset walking exact. The cursor is an
 * opaque base64url token that records the last row emitted and which SECTION it belongs to, so the walk
 * crosses the invite→member boundary correctly.
 */
const rosterCursor = z.discriminatedUnion('s', [
  // sentAt is the DB's own `::text` rendering (microsecond-lossless), re-cast to timestamptz on the way
  // back in — round-tripping through a JS `Date` would truncate to milliseconds and drop boundary rows
  // that share an exact `now()` (e.g. invites inserted in one batch).
  z.object({ s: z.literal('invite'), sentAt: z.string(), id: z.string() }),
  z.object({ s: z.literal('member'), active: z.boolean(), name: z.string(), id: z.string() }),
])
type RosterCursor = z.infer<typeof rosterCursor>

const encodeCursor = (c: RosterCursor): string =>
  Buffer.from(JSON.stringify(c), 'utf8').toString('base64url')

/** A malformed or wrong-shaped cursor is treated as the first page (returns null) rather than throwing. */
const decodeCursor = (raw: string | undefined): RosterCursor | null => {
  if (!raw) return null
  try {
    const parsed = rosterCursor.safeParse(
      JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')),
    )
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** The one projection a membership means on screen — the roster page and the detail read it identically. */
const membershipRows = (db: Db) =>
  db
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

/** A roster row paired with the cursor that resumes the walk right after it. */
type RosterEntry = { item: MemberSummary; cursor: RosterCursor }

/** The filters one roster request applies identically to both sections, resolved once per request. */
interface RosterFilter {
  companyId: string
  status: MembersQuery['status']
  role: MembersQuery['role']
  search: string | undefined
  at: Date
}

const wantsInvites = (status: MembersQuery['status']) => !status || status === 'pending_invite'
const wantsMemberships = (status: MembersQuery['status']) =>
  !status || status === 'active' || status === 'inactive'

/** `role = ANY(roles)` — the same role filter, whichever section's roles column it lands on. */
const hasRole = (
  role: MembersQuery['role'],
  col: typeof invites.roles | typeof memberships.roles,
) => (role ? sql`${role}::role = ANY(${col})` : undefined)

/** One search box, both sections: case-insensitive match on the name OR the phone number. */
const matchesSearch = (search: string | undefined, name: AnyPgColumn, phoneNumber: AnyPgColumn) =>
  search ? or(ilike(name, `%${search}%`), ilike(phoneNumber, `%${search}%`)) : undefined

/**
 * The invite section: pending, unexpired invites in the contract's `sentAt DESC, id ASC` order,
 * fetching up to `limit` rows so a full page can come from invites alone. A member cursor never
 * reaches here — the caller only runs this section on the first page or on an invite cursor.
 */
async function inviteEntries(
  db: Db,
  f: RosterFilter,
  cursor: RosterCursor | null,
  limit: number,
): Promise<RosterEntry[]> {
  const after =
    cursor?.s === 'invite'
      ? sql`(${invites.sentAt} < ${cursor.sentAt}::timestamptz OR (${invites.sentAt} = ${cursor.sentAt}::timestamptz AND ${invites.id} > ${cursor.id}))`
      : undefined
  const rows = await db
    .select({
      id: invites.id,
      name: invites.name,
      country_code: invites.phoneCountryCode,
      number: invites.phoneNumber,
      roles: invites.roles,
      sent_at: sql<string>`${invites.sentAt}::text`,
    })
    .from(invites)
    .where(
      and(
        eq(invites.companyId, f.companyId),
        eq(invites.status, 'pending'),
        gt(invites.expiresAt, f.at),
        hasRole(f.role, invites.roles),
        matchesSearch(f.search, invites.name, invites.phoneNumber),
        after,
      ),
    )
    .orderBy(desc(invites.sentAt), asc(invites.id))
    .limit(limit)
  return rows.map(
    (r): RosterEntry => ({
      item: {
        type: 'invite',
        invite_id: r.id,
        name: r.name ?? '',
        phone: { country_code: r.country_code, number: r.number },
        roles: r.roles as Role[],
        status: 'pending',
      },
      cursor: { s: 'invite', sentAt: r.sent_at, id: r.id },
    }),
  )
}

/**
 * The membership section: active A-Z then inactive A-Z, filling whatever the invites left (crossing the
 * boundary when the cursor pointed at an invite) or continuing from a member cursor.
 */
async function membershipEntries(
  db: Db,
  f: RosterFilter,
  cursor: RosterCursor | null,
  limit: number,
): Promise<RosterEntry[]> {
  const after =
    cursor?.s === 'member'
      ? sql`(${memberships.active} < ${cursor.active} OR (${memberships.active} = ${cursor.active} AND ${users.name} > ${cursor.name}) OR (${memberships.active} = ${cursor.active} AND ${users.name} = ${cursor.name} AND ${memberships.id} > ${cursor.id}))`
      : undefined
  const rows = await membershipRows(db)
    .where(
      and(
        eq(memberships.companyId, f.companyId),
        f.status === 'active' ? eq(memberships.active, true) : undefined,
        f.status === 'inactive' ? eq(memberships.active, false) : undefined,
        hasRole(f.role, memberships.roles),
        matchesSearch(f.search, users.name, users.phoneNumber),
        after,
      ),
    )
    .orderBy(desc(memberships.active), asc(users.name), asc(memberships.id))
    .limit(limit)
  return rows.map(
    (r): RosterEntry => ({
      item: {
        type: 'membership',
        membership_id: r.membership_id,
        user_id: r.user_id,
        name: r.name,
        phone: { country_code: r.country_code, number: r.number },
        roles: r.roles as Role[],
        status: r.active ? 'active' : 'inactive',
      },
      cursor: { s: 'member', active: r.active, name: r.name, id: r.membership_id },
    }),
  )
}

/** `active_total` counts ONLY active memberships — a field of its own; the envelope never carries a result total. */
async function activeTotal(db: Db, companyId: string): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(memberships)
    .where(and(eq(memberships.companyId, companyId), eq(memberships.active, true)))
  return rows[0]?.value ?? 0
}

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
      const cursor = decodeCursor(q.cursor)
      const limit = q.limit ?? 50
      // Fetch one extra row per page: its presence is the "there is more" signal, and it never ships.
      const needed = limit + 1
      const filter: RosterFilter = {
        companyId,
        status: q.status,
        role: q.role,
        search: q.search?.trim(),
        at: now(),
      }

      const entries: RosterEntry[] = []
      // The invite section runs while the cursor is still inside it (first page, or a cursor that
      // points at an invite); the membership section then fills whatever the invites left.
      if (wantsInvites(q.status) && (!cursor || cursor.s === 'invite')) {
        entries.push(...(await inviteEntries(db, filter, cursor, needed)))
      }
      if (wantsMemberships(q.status) && entries.length < needed) {
        entries.push(...(await membershipEntries(db, filter, cursor, needed - entries.length)))
      }

      const hasMore = entries.length > limit
      const page = entries.slice(0, limit)
      const last = page.at(-1)
      return {
        items: page.map((e) => e.item),
        next_cursor: hasMore && last ? encodeCursor(last.cursor) : null,
        active_total: await activeTotal(db, companyId),
      }
    },

    async member(companyId: string, membershipId: string): Promise<MemberDetail | null> {
      const at = now()
      const [row] = await membershipRows(db)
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
