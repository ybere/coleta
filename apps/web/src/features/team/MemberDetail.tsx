import type { Role } from '@coleta/contracts'
import { SdkError } from '@coleta/sdk'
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

  if (isPending || !member) return <p className="text-muted-foreground">Carregando…</p>

  const run = async (action: Promise<unknown>) => {
    setError(undefined)
    try {
      await action
    } catch (caught) {
      if (!(caught instanceof SdkError)) throw caught
      setError(
        caught.code === ORPHAN
          ? 'A empresa ficaria sem administrador. Promova outra pessoa antes.'
          : (caught.code ?? 'Não foi possível salvar'),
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
    <section className="flex flex-col gap-4">
      <h1 className="font-semibold text-2xl">{member.name || member.phone.number}</h1>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-medium text-foreground">Papéis</h2>
        <label className="flex items-center gap-2 text-foreground text-sm">
          <input
            type="checkbox"
            checked={member.roles.includes('admin')}
            onChange={() => toggleRole('admin')}
          />
          Administrador
        </label>
        <label className="flex items-center gap-2 text-foreground text-sm">
          <input
            type="checkbox"
            checked={member.roles.includes('driver')}
            onChange={() => toggleRole('driver')}
          />
          Motorista
        </label>
      </section>

      <div className="flex gap-2">
        {member.pending_invite && (
          <button
            type="button"
            onClick={() => run(resend.mutateAsync(member.pending_invite!.invite_id))}
            className="rounded-sm border border-border px-4 py-2"
          >
            Reenviar convite
          </button>
        )}

        <button
          type="button"
          onClick={() =>
            run(setStatus.mutateAsync({ membershipId, active: member.status !== 'active' }))
          }
          className="rounded-sm border border-border px-4 py-2"
        >
          {member.status === 'active' ? 'Desativar' : 'Reativar'}
        </button>
      </div>
    </section>
  )
}
