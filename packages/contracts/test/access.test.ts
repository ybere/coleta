import { describe, expect, it } from 'vitest'
import {
  createInvite,
  memberDetail,
  membersQuery,
  membersResult,
  setMemberRoles,
} from '../src/access'
import { setActive } from '../src/common/params'

const ID = '01890a5d-ac96-774b-bcce-b302099a8057'
const PHONE = { country_code: '+55', number: '11987654321' }

describe('createInvite', () => {
  it('takes a phone, an optional name and at least one role', () => {
    const parsed = createInvite.parse({ id: ID, phone: PHONE, name: 'Ana', roles: ['driver'] })
    expect(parsed.roles).toEqual(['driver'])
  })

  it('rejects an empty role set — an invite with no role grants nothing', () => {
    expect(createInvite.safeParse({ id: ID, phone: PHONE, roles: [] }).success).toBe(false)
  })

  it('never takes a company — the tenant comes from the token', () => {
    const parsed = createInvite.parse({
      id: ID,
      phone: PHONE,
      roles: ['admin'],
      company_id: ID,
    })
    expect('company_id' in parsed).toBe(false)
  })
})

describe('setMemberRoles', () => {
  it('takes the COMPLETE desired set, not a delta', () => {
    expect(setMemberRoles.parse({ roles: ['admin', 'driver'] }).roles).toEqual(['admin', 'driver'])
  })

  it('rejects an empty set', () => {
    expect(setMemberRoles.safeParse({ roles: [] }).success).toBe(false)
  })

  it('never names the membership — that is the path', () => {
    expect('membership_id' in setMemberRoles.parse({ membership_id: ID, roles: ['admin'] })).toBe(
      false,
    )
  })
})

describe('a membership status', () => {
  it('reuses the shared setActive body — one grammar for producers, localities and members', () => {
    expect(setActive.parse({ active: false }).active).toBe(false)
    expect(setActive.parse({ active: true }).active).toBe(true)
  })
})

describe('membersQuery', () => {
  it('accepts search, role and status filters plus a cursor', () => {
    const parsed = membersQuery.parse({
      search: 'ana',
      role: 'driver',
      status: 'pending_invite',
      cursor: 'abc',
      limit: '50',
    })
    expect(parsed.limit).toBe(50)
    expect(parsed.status).toBe('pending_invite')
  })

  it('rejects an unknown status', () => {
    expect(membersQuery.safeParse({ status: 'banned' }).success).toBe(false)
  })
})

describe('membersResult', () => {
  it('mixes memberships and invites, discriminated by type, with active_total apart', () => {
    const parsed = membersResult.parse({
      items: [
        {
          type: 'invite',
          invite_id: ID,
          name: 'Ana',
          phone: PHONE,
          roles: ['driver'],
          status: 'pending',
        },
        {
          type: 'membership',
          membership_id: ID,
          user_id: ID,
          name: 'Bruno',
          phone: PHONE,
          roles: ['admin'],
          status: 'active',
        },
      ],
      next_cursor: null,
      active_total: 1,
    })
    expect(parsed.items.length).toBeGreaterThan(0)
    const firstItem = parsed.items[0]
    if (firstItem) {
      expect(firstItem.type).toBe('invite')
    }
    expect(parsed.active_total).toBe(1)
  })

  it('carries NO total — the envelope never counts results', () => {
    const parsed = membersResult.parse({ items: [], next_cursor: null, active_total: 0 })
    expect('total' in parsed).toBe(false)
  })
})

describe('memberDetail', () => {
  it('adds the pending_invite block to the summary', () => {
    const parsed = memberDetail.parse({
      type: 'membership',
      membership_id: ID,
      user_id: ID,
      name: 'Bruno',
      phone: PHONE,
      roles: ['admin'],
      status: 'active',
      pending_invite: {
        invite_id: ID,
        sent_at: '2026-07-12T12:00:00Z',
        expires_at: '2026-07-19T12:00:00Z',
      },
    })
    if (parsed.pending_invite) {
      expect(parsed.pending_invite.invite_id).toBe(ID)
    }
  })
})
