import type { MemberSummary } from '@coleta/contracts'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMembers } from './hooks'

const ROLE_LABEL: Record<string, string> = { admin: 'Administrador', driver: 'Motorista' }

/**
 * Invites and memberships share one list, discriminated by `type` — different aggregates, one roster in
 * the admin's head. `active_total` is a product counter, deliberately not a pagination total.
 */
function MemberRow({ member }: { member: MemberSummary }) {
  const roles = member.roles.map((r) => ROLE_LABEL[r] ?? r).join(', ')

  if (member.type === 'invite') {
    return (
      <li>
        <span>{member.name || member.phone.number}</span>
        <span>{roles}</span>
        <span>Convite pendente</span>
      </li>
    )
  }

  return (
    <li>
      <Link to={`/team/${member.membership_id}`}>{member.name || member.phone.number}</Link>
      <span>{roles}</span>
      <span>{member.status === 'active' ? 'Ativo' : 'Inativo'}</span>
    </li>
  )
}

export function TeamList() {
  const [search, setSearch] = useState('')
  const { data, isPending, isError } = useMembers(search ? { search } : {})

  return (
    <main>
      <header>
        <h1>Equipe</h1>
        {data && <p>{data.active_total} ativo(s)</p>}
        <Link to="/team/new">Convidar</Link>
      </header>

      <label htmlFor="search">Buscar</label>
      <input id="search" value={search} onChange={(e) => setSearch(e.target.value)} />

      {isPending && <p>Carregando…</p>}
      {isError && <p role="alert">Não foi possível carregar a equipe.</p>}
      {data && (
        <ul>
          {data.items.map((member) => (
            <MemberRow
              key={member.type === 'invite' ? member.invite_id : member.membership_id}
              member={member}
            />
          ))}
        </ul>
      )}
    </main>
  )
}
