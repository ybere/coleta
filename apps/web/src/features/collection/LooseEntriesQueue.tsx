import type { LooseEntryItem } from '@coleta/contracts'
import { useState } from 'react'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { useLocalities } from '../localities/hooks'
import { useProducers } from '../producers/hooks'
import { useLooseEntries, useResolveLooseEntry } from './hooks'

type Action = 'link' | 'create' | null
type Option = { id: string; name: string }

/** The link half of the resolution: pick an existing producer, then send the declared `link`. */
function LinkProducerForm({
  options,
  producerId,
  onSelect,
  onSubmit,
}: {
  options: Option[]
  producerId: string
  onSelect: (id: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="flex items-end gap-2">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground">Produtor</span>
        <select
          value={producerId}
          onChange={(event) => onSelect(event.target.value)}
          className="rounded-sm border border-border bg-surface px-3 py-2"
        >
          <option value="">Selecione</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={!producerId}
        onClick={onSubmit}
        className="rounded-pill bg-primary px-4 py-2 font-medium text-surface"
      >
        Vincular coleta
      </button>
    </div>
  )
}

/** The create half: name + locality for the producer the catalog does not know yet. */
function CreateProducerForm({
  localities,
  name,
  localityId,
  onName,
  onLocality,
  onSubmit,
}: {
  localities: Option[]
  name: string
  localityId: string
  onName: (name: string) => void
  onLocality: (id: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="flex items-end gap-2">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground">Nome do produtor</span>
        <input
          value={name}
          onChange={(event) => onName(event.target.value)}
          className="rounded-sm border border-border bg-surface px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground">Localidade</span>
        <select
          value={localityId}
          onChange={(event) => onLocality(event.target.value)}
          className="rounded-sm border border-border bg-surface px-3 py-2"
        >
          <option value="">Selecione</option>
          {localities.map((locality) => (
            <option key={locality.id} value={locality.id}>
              {locality.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={!name || !localityId}
        onClick={onSubmit}
        className="rounded-pill bg-primary px-4 py-2 font-medium text-surface"
      >
        Criar e vincular
      </button>
    </div>
  )
}

/** How the two-call create-and-link flow ended — each failure half maps to its own recovery. */
type CreateAndLinkResult =
  | { outcome: 'linked' }
  | { outcome: 'create-failed' }
  | { outcome: 'link-failed'; producer: Option }

/**
 * Two calls, in this order: no endpoint creates a producer as a side effect of a collection. The
 * split result matters because the halves fail differently — a failed creation persisted nothing,
 * while a failed link leaves a REAL producer behind that the retry must reuse, never recreate.
 */
async function createThenLink(
  create: () => Promise<Option>,
  link: (producerId: string) => Promise<unknown>,
): Promise<CreateAndLinkResult> {
  const producer = await create().catch(() => null)
  if (!producer) return { outcome: 'create-failed' }
  try {
    await link(producer.id)
    return { outcome: 'linked' }
  } catch {
    return { outcome: 'link-failed', producer }
  }
}

/* The just-created producer is not in the cached list until the link succeeds and invalidates
   it — without this option the preserved selection would render blank. */
function withCreated(options: Option[], created: Option | null): Option[] {
  return created && !options.some((option) => option.id === created.id)
    ? options.concat(created)
    : options
}

/** The three mutually exclusive destinations of a loose collection (F10). */
function RowActions({ entry }: { entry: LooseEntryItem }) {
  const [action, setAction] = useState<Action>(null)
  const [producerId, setProducerId] = useState('')
  const [name, setName] = useState('')
  const [localityId, setLocalityId] = useState('')
  const [error, setError] = useState<string | null>(null)
  /** A producer whose creation persisted but whose link did not — it must survive the retry. */
  const [created, setCreated] = useState<Option | null>(null)
  const { data: producers } = useProducers({ active: true })
  const { data: localities } = useLocalities()
  const resolve = useResolveLooseEntry()
  const sdk = useSdk()

  const producerOptions = withCreated(
    producers?.items.map((producer) => ({ id: producer.producer_id, name: producer.name })) ?? [],
    created,
  )
  const localityOptions =
    localities?.items.map((locality) => ({ id: locality.locality_id, name: locality.name })) ?? []

  const createAndLink = async () => {
    setError(null)
    const result = await createThenLink(
      async () => {
        const producer = await sdk.catalog.createProducer({
          id: uuidv7(),
          name,
          locality_id: localityId,
          active: true,
        })
        return { id: producer.producer_id, name: producer.name }
      },
      (newProducerId) =>
        resolve.mutateAsync({ entryId: entry.entry_id, action: 'link', producerId: newProducerId }),
    )
    if (result.outcome === 'create-failed') {
      // Nothing persisted, so the form stays open and retrying is safe.
      setError('Não foi possível criar o produtor. Tente de novo.')
      return
    }
    if (result.outcome === 'link-failed') {
      // The producer EXISTS now: restarting from the create form would mint another uuidv7 and a
      // duplicate in the catalog. Reopen the link form with it selected, so the retry sends only
      // the missing half.
      setCreated(result.producer)
      setProducerId(result.producer.id)
      setAction('link')
      setError('Produtor criado, mas o vínculo falhou. Vincule novamente.')
      return
    }
    setAction(null)
  }

  const link = () => {
    setError(null)
    // `action` is explicit: the empty "Selecione" option is exactly the `''` that used to reach
    // the destructive arm when the arm was chosen by truthiness.
    resolve.mutate(
      { entryId: entry.entry_id, action: 'link', producerId },
      {
        // The ACCEPTED write closes the form, never the click: a refused link that closed it would
        // leave the collection in the queue with no explanation, and the operator reads that as done.
        onSuccess: () => setAction(null),
        onError: () => setError('Não foi possível vincular a coleta. Tente de novo.'),
      },
    )
  }

  /** The arm that DESTROYS the attribution (a superseding zero, F10) — the last one that may be mute. */
  const discard = () => {
    setError(null)
    resolve.mutate(
      { entryId: entry.entry_id, action: 'discard' },
      { onError: () => setError('Não foi possível descartar a coleta. Tente de novo.') },
    )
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
        <button type="button" onClick={discard} className="text-destructive text-sm">
          Descartar
        </button>
      </div>

      {action === 'link' ? (
        <LinkProducerForm
          options={producerOptions}
          producerId={producerId}
          onSelect={setProducerId}
          onSubmit={link}
        />
      ) : null}

      {action === 'create' ? (
        <CreateProducerForm
          localities={localityOptions}
          name={name}
          localityId={localityId}
          onName={setName}
          onLocality={setLocalityId}
          onSubmit={createAndLink}
        />
      ) : null}

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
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
