import type { Role } from '@coleta/contracts'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMember, useResendInvite, useSetMembershipStatus, useSetRoles } from './hooks'

const ORPHAN = 'the company would be left without an admin'

/**
 * The invariant is enforced by the SERVER; the UI merely explains it. So we do not try to predict it —
 * we attempt the command and, if the server rejects it, we say why. That way the UI cannot drift out of
 * step with the rule.
 */
export function MemberDetail() {
  const { membershipId = '' } = useParams()
  const { data: member, isPending } = useMember(membershipId)
  const setRoles = useSetRoles()
  const setStatus = useSetMembershipStatus()
  const resend = useResendInvite()
  const [error, setError] = useState<string>()

  if (isPending || !member) return <p>Carregando…</p>

  const run = async (action: Promise<unknown>) => {
    setError(undefined)
    const result = await action
    if (
      result &&
      typeof result === 'object' &&
      'status' in result &&
      result.status === 'rejected'
    ) {
      const { reason } = result as unknown as { reason: string }
      setError(
        reason === ORPHAN
          ? 'A empresa ficaria sem administrador. Promova outra pessoa antes.'
          : reason,
      )
    }
  }

  const toggleRole = (role: Role) => {
    const next = member.roles.includes(role)
      ? member.roles.filter((r) => r !== role)
      : [...member.roles, role]
    if (next.length === 0) return setError('A pessoa precisa de ao menos um papel.')
    return run(setRoles.mutateAsync({ membershipId, roles: next as [Role, ...Role[]] }))
  }

  return (
    <main>
      <h1>{member.name || member.phone.number}</h1>
      {error && <p role="alert">{error}</p>}

      <fieldset>
        <legend>Papéis</legend>
        <label>
          <input
            type="checkbox"
            checked={member.roles.includes('admin')}
            onChange={() => toggleRole('admin')}
          />
          Administrador
        </label>
        <label>
          <input
            type="checkbox"
            checked={member.roles.includes('driver')}
            onChange={() => toggleRole('driver')}
          />
          Motorista
        </label>
      </fieldset>

      {member.pending_invite && (
        <button
          type="button"
          onClick={() => run(resend.mutateAsync(member.pending_invite!.invite_id))}
        >
          Reenviar convite
        </button>
      )}

      <button
        type="button"
        onClick={() =>
          run(setStatus.mutateAsync({ membershipId, active: member.status !== 'active' }))
        }
      >
        {member.status === 'active' ? 'Desativar' : 'Reativar'}
      </button>
    </main>
  )
}
