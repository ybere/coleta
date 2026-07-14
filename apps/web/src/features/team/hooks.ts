import type { MembersQuery } from '@coleta/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { useAuth } from '../auth/AuthProvider'

const KEY = ['team'] as const

export function useMembers(query: MembersQuery) {
  const sdk = useSdk()
  // The company id is part of the key: the AuthProvider clears the cache on switch/logout, and this
  // is the second line of defence — a cache entry can never be served across tenants by key collision.
  const { company } = useAuth()
  return useQuery({
    queryKey: [...KEY, company?.company_id, query],
    queryFn: () => sdk.access.members(query),
  })
}

export function useMember(membershipId: string) {
  const sdk = useSdk()
  const { company } = useAuth()
  return useQuery({
    queryKey: [...KEY, company?.company_id, 'member', membershipId],
    queryFn: () => sdk.access.member(membershipId),
  })
}

/**
 * Every team command invalidates the roster, because every one of them changes it — an invite adds a row,
 * a role change rewrites one, a deactivation moves one to the bottom of the ordering.
 */
function useTeamCommand<TInput, TOutput>(run: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export function useCreateInvite() {
  const sdk = useSdk()
  return useTeamCommand(
    (input: {
      phone: { country_code: string; number: string }
      name?: string
      roles: ['admin' | 'driver', ...('admin' | 'driver')[]]
    }) => sdk.access.createInvite({ id: uuidv7(), ...input }),
  )
}

export function useResendInvite() {
  const sdk = useSdk()
  return useTeamCommand((inviteId: string) =>
    sdk.access.resendInvite({ id: uuidv7(), invite_id: inviteId }),
  )
}

export function useSetRoles() {
  const sdk = useSdk()
  return useTeamCommand(
    (input: { membershipId: string; roles: ['admin' | 'driver', ...('admin' | 'driver')[]] }) =>
      sdk.access.setRoles({ id: uuidv7(), membership_id: input.membershipId, roles: input.roles }),
  )
}

export function useSetMembershipStatus() {
  const sdk = useSdk()
  return useTeamCommand((input: { membershipId: string; active: boolean }) =>
    sdk.access.setMembershipStatus({
      id: uuidv7(),
      membership_id: input.membershipId,
      active: input.active,
    }),
  )
}
