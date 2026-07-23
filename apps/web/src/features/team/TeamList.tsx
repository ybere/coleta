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
      <li className="flex items-center justify-between rounded-sm border border-border bg-surface px-4 py-3">
        <div className="flex flex-col">
          <span className="font-medium text-foreground">{member.name || member.phone.number}</span>
          <span className="text-muted-foreground text-md">{roles}</span>
        </div>
        <span className="text-muted-foreground">Convite pendente</span>
      </li>
    )
  }

  return (
    <li>
      <Link
        to={`/team/${member.membership_id}`}
        className="flex w-full items-center justify-between rounded-sm border border-border bg-surface px-4 py-3 text-left"
      >
        <div className="flex flex-col">
          <span className="font-medium text-foreground">{member.name || member.phone.number}</span>
          <span className="text-muted-foreground text-md">{roles}</span>
        </div>
        <span className={member.status === 'active' ? 'text-success' : 'text-faint'}>
          {member.status === 'active' ? 'Ativo' : 'Inativo'}
        </span>
      </Link>
    </li>
  )
}

export function TeamList() {
  const [search, setSearch] = useState('')
  const { data, isPending, isError } = useMembers(search ? { search } : {})

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="font-semibold text-2xl">Equipe</h1>
        <div className="flex items-center gap-2">
          {data && (
            <span className="rounded-pill bg-primary-wash px-3 py-1 font-medium text-primary-ink text-sm">
              {data.active_total} ativo(s)
            </span>
          )}
          <Link to="/team/new" className="rounded-sm bg-primary px-4 py-2 font-medium text-surface">
            Convidar
          </Link>
        </div>
      </header>

      <input
        type="search"
        aria-label="Buscar"
        placeholder="Buscar membro"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="rounded-sm border border-border px-3 py-2"
      />

      {isPending && <p className="text-muted-foreground">Carregando…</p>}
      {isError && (
        <p role="alert" className="text-danger text-sm">
          Não foi possível carregar a equipe.
        </p>
      )}
      {data && (
        <ul className="flex flex-col gap-2">
          {data.items.map((member) => (
            <MemberRow
              key={member.type === 'invite' ? member.invite_id : member.membership_id}
              member={member}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
