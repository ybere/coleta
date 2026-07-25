import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { type ProducerFilters, useProducers } from './hooks'

export function ProducersList() {
  const [search, setSearch] = useState('')
  const [activeOnly, setActiveOnly] = useState(false)
  const navigate = useNavigate()

  const filters: ProducerFilters = {
    ...(search ? { search } : {}),
    ...(activeOnly ? { active: true } : {}),
  }

  const { data, isLoading } = useProducers(filters)

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="font-semibold text-2xl">Produtores</h1>
        <div className="flex items-center gap-2">
          <span
            data-testid="active-total-badge"
            className="rounded-pill bg-primary-wash px-3 py-1 font-medium text-primary-ink text-sm"
          >
            {data?.active_total ?? 0} ativos
          </span>
          <button
            type="button"
            onClick={() => navigate('/producers/new')}
            className="rounded-sm bg-primary px-4 py-2 font-medium text-surface"
          >
            Novo produtor
          </button>
        </div>
      </header>

      <div className="flex items-center gap-4">
        <input
          type="search"
          placeholder="Buscar produtor"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="flex-1 rounded-sm border border-border px-3 py-2"
        />
        <label className="flex items-center gap-2 text-muted-foreground text-sm">
          <input
            type="checkbox"
            checked={activeOnly}
            onChange={(event) => setActiveOnly(event.target.checked)}
          />
          Apenas ativos
        </label>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Carregando...</p>
      ) : data && data.items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {data.items.map((producer) => (
            <li key={producer.producer_id}>
              <button
                type="button"
                onClick={() => navigate(`/producers/${producer.producer_id}`)}
                className="flex w-full items-center justify-between rounded-sm border border-border bg-surface px-4 py-3 text-left"
              >
                <div className="flex flex-col">
                  <span className="font-medium text-foreground">{producer.name}</span>
                  <span className="text-muted-foreground text-md">{producer.locality.name}</span>
                </div>
                <span className={producer.active ? 'text-success' : 'text-faint'}>
                  {producer.active ? 'Ativo' : 'Inativo'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Nenhum produtor encontrado</p>
      )}
    </section>
  )
}
