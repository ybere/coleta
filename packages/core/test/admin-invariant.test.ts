import { describe, expect, it } from 'vitest'
import { type MembershipSnapshot, wouldOrphanCompany } from '../src/access/admin-invariant'

const admin = (id: string, active = true): MembershipSnapshot => ({
  membershipId: id,
  roles: ['admin'],
  active,
})
const driver = (id: string, active = true): MembershipSnapshot => ({
  membershipId: id,
  roles: ['driver'],
  active,
})

describe('wouldOrphanCompany', () => {
  it('rejects removing the admin role from the only admin', () => {
    const memberships = [admin('m1'), driver('m2')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextRoles: ['driver'] })).toBe(
      true,
    )
  })

  it('rejects deactivating the only admin', () => {
    const memberships = [admin('m1'), driver('m2')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextActive: false })).toBe(true)
  })

  it('allows removing the admin role when another active admin remains', () => {
    const memberships = [admin('m1'), admin('m2')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextRoles: ['driver'] })).toBe(
      false,
    )
  })

  it('does not count an INACTIVE admin as an admin', () => {
    const memberships = [admin('m1'), admin('m2', false)]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextRoles: ['driver'] })).toBe(
      true,
    )
  })

  it('allows a change that keeps the admin role', () => {
    const memberships = [admin('m1')]
    expect(
      wouldOrphanCompany({ memberships, membershipId: 'm1', nextRoles: ['admin', 'driver'] }),
    ).toBe(false)
  })

  it('allows reactivating', () => {
    const memberships = [admin('m1', false), admin('m2')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextActive: true })).toBe(false)
  })

  it('ignores an unknown membership id (nothing changes, nothing orphans)', () => {
    const memberships = [admin('m1')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'ghost', nextRoles: ['driver'] })).toBe(
      false,
    )
  })

  it('rejects a change on the only admin of a single-member company', () => {
    const memberships = [admin('m1')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextActive: false })).toBe(true)
  })
})
