/**
 * Pure guard for the invariant "a company is NEVER left without an admin".
 *
 * The company's access is only as alive as its active admins: an inactive membership carries no
 * access, so an inactive admin does not count. `set-roles` and `set-membership-status` both funnel
 * through here before they touch the database.
 *
 * No I/O: the service loads the company's memberships and asks this what the change would do.
 */
export type Role = 'admin' | 'driver'

export interface MembershipSnapshot {
  membershipId: string
  roles: Role[]
  active: boolean
}

const isActiveAdmin = (m: MembershipSnapshot): boolean => m.active && m.roles.includes('admin')

/**
 * `nextRoles` / `nextActive` describe the intended change; whichever is omitted stays as it is.
 * Returns true when applying the change would leave the company with zero active admins.
 */
export function wouldOrphanCompany(params: {
  memberships: MembershipSnapshot[]
  membershipId: string
  nextRoles?: Role[]
  nextActive?: boolean
}): boolean {
  const { memberships, membershipId, nextRoles, nextActive } = params
  const after = memberships.map((m) =>
    m.membershipId === membershipId
      ? { ...m, roles: nextRoles ?? m.roles, active: nextActive ?? m.active }
      : m,
  )
  return !after.some(isActiveAdmin)
}
