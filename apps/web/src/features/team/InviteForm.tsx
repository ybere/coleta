import type { Role } from '@coleta/contracts'
import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCreateInvite } from './hooks'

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
    const result = await createInvite.mutateAsync({
      phone: { country_code: '+55', number },
      name: name || undefined,
      roles: roles as [Role, ...Role[]],
    })
    if (
      result &&
      typeof result === 'object' &&
      'status' in result &&
      result.status === 'rejected'
    ) {
      const { reason } = result as unknown as { reason: string }
      return setError(REASONS[reason] ?? reason)
    }
    navigate('/team')
  }

  return (
    <main>
      <h1>Convidar</h1>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={submit}>
        <label htmlFor="phone">Telefone</label>
        <input
          id="phone"
          inputMode="numeric"
          value={number}
          onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))}
        />

        <label htmlFor="name">Nome</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} />

        <fieldset>
          <legend>Papéis</legend>
          <label>
            <input
              type="checkbox"
              checked={roles.includes('admin')}
              onChange={() => toggle('admin')}
            />
            Administrador
          </label>
          <label>
            <input
              type="checkbox"
              checked={roles.includes('driver')}
              onChange={() => toggle('driver')}
            />
            Motorista
          </label>
        </fieldset>

        <button type="submit" disabled={roles.length === 0 || number.length < 10}>
          Enviar convite
        </button>
      </form>
    </main>
  )
}
