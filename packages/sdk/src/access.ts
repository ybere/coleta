import {
  type CreatedResource,
  type CreateInvite,
  createdResource,
  createInvite,
  type MemberDetail,
  type MembersQuery,
  memberDetail,
  membersQuery,
  membersResult,
  type SetActive,
  type SetMemberRoles,
  setActive,
  setMemberRoles,
} from '@coleta/contracts'
import type { Http } from './http'

export function createAccessClient(http: Http) {
  return {
    createInvite: (cmd: CreateInvite): Promise<CreatedResource> =>
      http.post('/v1/access/invites', createInvite.parse(cmd), createdResource),

    resendInvite: (inviteId: string): Promise<void> =>
      http.postVoid(`/v1/access/invites/${inviteId}/resend`),

    setMemberRoles: (membershipId: string, input: SetMemberRoles): Promise<MemberDetail> =>
      http.put(
        `/v1/access/members/${membershipId}/roles`,
        setMemberRoles.parse(input),
        memberDetail,
      ),
    setMemberActive: (membershipId: string, input: SetActive): Promise<MemberDetail> =>
      http.put(`/v1/access/members/${membershipId}/active`, setActive.parse(input), memberDetail),

    members: (query: MembersQuery = {}) =>
      http.get('/v1/access/members', membersQuery.parse(query), membersResult),
    member: (membershipId: string) =>
      http.get(`/v1/access/members/${membershipId}`, undefined, memberDetail),
  }
}
