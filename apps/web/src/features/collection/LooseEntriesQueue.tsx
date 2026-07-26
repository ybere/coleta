import type { LooseEntryItem } from '@coleta/contracts'
import { useState } from 'react'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { useLocalities } from '../localities/hooks'
import { useProducers } from '../producers/hooks'
import { useLooseEntries, useResolveLooseEntry } from './hooks'

type Action = 'link' | 'create' | null

/** The three mutually exclusive destinations of a loose collection (F10). */
function RowActions({ entry }: { entry: LooseEntryItem }) {
  const [action, setAction] = useState<Action>(null)
  const [producerId, setProducerId] = useState('')
  const [name, setName] = useState('')
  const [localityId, setLocalityId] = useState('')
  const { data: producers } = useProducers({ active: true })
  const { data: localities } = useLocalities()
  const resolve = useResolveLooseEntry()
  const sdk = useSdk()

  const createAndLink = async () => {
    // Two calls, in this order: no endpoint creates a producer as a side effect of a collection.
    const created = await sdk.catalog.createProducer({
      id: uuidv7(),
      name,
      locality_id: localityId,
      active: true,
    })
    resolve.mutate({ entryId: entry.entry_id, action: 'link', producerId: created.producer_id })
    setAction(null)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-3">
        <button type="button" onClick={() => setAction('link')} className="text-primary text-sm">
          Vincular a produtor
        </button>
        <button type="button" onClick={() => setAction('create')} className="text-primary text-sm">
          Criar produtor e vincular
        </button>
        <button
          type="button"
          onClick={() => resolve.mutate({ entryId: entry.entry_id, action: 'discard' })}
          className="text-danger text-sm"
        >
          Descartar
        </button>
      </div>

      {action === 'link' ? (
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Produtor</span>
            <select
              value={producerId}
              onChange={(event) => setProducerId(event.target.value)}
              className="rounded-sm border border-border bg-surface px-3 py-2"
            >
              <option value="">Selecione</option>
              {producers?.items.map((producer) => (
                <option key={producer.producer_id} value={producer.producer_id}>
                  {producer.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!producerId}
            onClick={() => {
              // `action` is explicit: the empty option above is exactly the `''` that used to
              // reach the destructive arm when the arm was chosen by truthiness.
              resolve.mutate({ entryId: entry.entry_id, action: 'link', producerId })
              setAction(null)
            }}
            className="rounded-pill bg-primary px-4 py-2 font-medium text-surface"
          >
            Vincular coleta
          </button>
        </div>
      ) : null}

      {action === 'create' ? (
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Nome do produtor</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="rounded-sm border border-border bg-surface px-3 py-2"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Localidade</span>
            <select
              value={localityId}
              onChange={(event) => setLocalityId(event.target.value)}
              className="rounded-sm border border-border bg-surface px-3 py-2"
            >
              <option value="">Selecione</option>
              {localities?.items.map((locality) => (
                <option key={locality.locality_id} value={locality.locality_id}>
                  {locality.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!name || !localityId}
            onClick={createAndLink}
            className="rounded-pill bg-primary px-4 py-2 font-medium text-surface"
          >
            Criar e vincular
          </button>
        </div>
      ) : null}
    </div>
  )
}

/** The review queue for collections registered outside a route (tela 27). */
export function LooseEntriesQueue() {
  const { data, isLoading, isError } = useLooseEntries()

  /* A failed read must NOT borrow the settled sentence: "Tudo vinculado." is what sends the admin
     away, and an unresolved loose collection is milk outside every producer's total — and payment. */
  if (isError)
    return <p className="text-destructive">Não foi possível carregar as coletas avulsas.</p>
  if (isLoading || !data) return <p className="text-muted-foreground">Carregando...</p>
  if (data.items.length === 0) {
    return (
      <p className="text-muted-foreground">Nenhuma coleta avulsa aguardando. Tudo vinculado.</p>
    )
  }

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">Coletas fora da rota</h1>
        <span className="text-muted-foreground text-sm">
          {data.pending_total} coleta{data.pending_total === 1 ? '' : 's'} · {data.pending_liters} L
          fora do total
        </span>
      </header>

      <ul className="flex flex-col gap-2">
        {data.items.map((entry) => (
          <li
            key={entry.entry_id}
            className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col">
                <span className="font-medium">{entry.note ?? 'Sem identificação'}</span>
                <span className="text-muted-foreground text-sm">
                  {entry.driver.name} · {entry.route.name}
                </span>
                <span className="text-muted-foreground text-sm">
                  {new Date(entry.occurred_at).toLocaleString('pt-BR')}
                  {entry.locality_name ? ` · perto de ${entry.locality_name}` : ''}
                </span>
              </div>
              <span className="font-semibold text-lg">{entry.liters} L</span>
            </div>
            <RowActions entry={entry} />
          </li>
        ))}
      </ul>
    </section>
  )
}
