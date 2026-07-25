import type { Role } from '@coleta/contracts'
import { SdkError } from '@coleta/sdk'
import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCreateInvite } from './hooks'

/**
 * Keyed by the API's problem CODE — the very strings the rejections used to carry as `reason`, kept
 * literally through the move to problem+json precisely so this table did not have to be rewritten
 * (ADR-0008).
 */
const REASONS: Record<string, string> = {
  'already a member': 'Esse telefone já é membro da empresa.',
  'already invited': 'Esse telefone já tem um convite pendente.',
}

/** The admin does not choose the channel — Messaging decides (WhatsApp, falling back to SMS). */
export function InviteForm() {
  const navigate = useNavigate()
  const createInvite = useCreateInvite()
  const [number, setNumber] = useState('')
  const [name, setName] = useState('')
  const [roles, setRoles] = useState<Role[]>(['driver'])
  const [error, setError] = useState<string>()

  const toggle = (role: Role) =>
    setRoles((current) =>
      current.includes(role) ? current.filter((r) => r !== role) : [...current, role],
    )

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(undefined)
    try {
      await createInvite.mutateAsync({
        phone: { country_code: '+55', number },
        name: name || undefined,
        roles: roles as [Role, ...Role[]],
      })
    } catch (caught) {
      if (caught instanceof SdkError && caught.code) {
        return setError(REASONS[caught.code] ?? caught.code)
      }
      return setError('Não foi possível convidar')
    }
    navigate('/team')
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-semibold text-2xl">Convidar</h1>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">Telefone</span>
          <input
            inputMode="numeric"
            value={number}
            onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))}
            className="rounded-sm border border-border px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">Nome</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-sm border border-border px-3 py-2"
          />
        </label>

        <section className="flex flex-col gap-2">
          <h2 className="font-medium text-foreground">Papéis</h2>
          <label className="flex items-center gap-2 text-foreground text-sm">
            <input
              type="checkbox"
              checked={roles.includes('admin')}
              onChange={() => toggle('admin')}
            />
            Administrador
          </label>
          <label className="flex items-center gap-2 text-foreground text-sm">
            <input
              type="checkbox"
              checked={roles.includes('driver')}
              onChange={() => toggle('driver')}
            />
            Motorista
          </label>
        </section>

        <button
          type="submit"
          disabled={roles.length === 0 || number.length < 10}
          className="rounded-sm bg-primary px-4 py-2 font-medium text-surface disabled:opacity-60"
        >
          Enviar convite
        </button>
      </form>
    </section>
  )
}
