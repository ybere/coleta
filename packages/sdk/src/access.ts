import {
  type CommandResult,
  type CreateInvite,
  commandResult,
  createInvite,
  type MembersQuery,
  memberDetail,
  membersQuery,
  membersResult,
  type ResendInvite,
  resendInvite,
  type SetMembershipStatus,
  type SetRoles,
  setMembershipStatus,
  setRoles,
} from '@coleta/contracts'
import type { Http } from './http'

export function createAccessClient(http: Http) {
  return {
    createInvite: (cmd: CreateInvite): Promise<CommandResult> =>
      http.post('/v1/access/create-invite', createInvite.parse(cmd), commandResult),
    resendInvite: (cmd: ResendInvite): Promise<CommandResult> =>
      http.post('/v1/access/resend-invite', resendInvite.parse(cmd), commandResult),
    setRoles: (cmd: SetRoles): Promise<CommandResult> =>
      http.post('/v1/access/set-roles', setRoles.parse(cmd), commandResult),
    setMembershipStatus: (cmd: SetMembershipStatus): Promise<CommandResult> =>
      http.post('/v1/access/set-membership-status', setMembershipStatus.parse(cmd), commandResult),

    members: (query: MembersQuery = {}) =>
      http.get('/v1/access/members', membersQuery.parse(query), membersResult),
    member: (membershipId: string) =>
      http.get('/v1/access/member', { membership_id: membershipId }, memberDetail),
  }
}
