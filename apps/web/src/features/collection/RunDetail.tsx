import type { RunDetailResult } from '@coleta/contracts'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { STATUS_LABEL, useCorrectEntry, useFinalizeRun, useReopenRun, useRun } from './hooks'

type ProducerRow = RunDetailResult['localities'][number]['producers'][number]

/**
 * The correction form. It never edits a value: it sends a NEW one, and the copy says so — an admin who
 * believes they are erasing history will eventually be surprised by the ledger (#22).
 */
function CorrectionForm({ row, onDone }: { row: ProducerRow; onDone: () => void }) {
  const [liters, setLiters] = useState(String(row.liters ?? 0))
  const [error, setError] = useState<string | null>(null)
  const correct = useCorrectEntry()

  return (
    <form
      className="flex flex-col gap-2 pt-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (!row.entry_id) return
        setError(null)
        correct.mutate(
          { entryId: row.entry_id, liters: Number(liters) },
          {
            onSuccess: onDone,
            /* A refused correction that says nothing is indistinguishable from a saved one — the
               server refuses an already-superseded entry, and the form closing on its own would be
               the only feedback. The write half of the rule the reads already follow. */
            onError: () => setError('Não foi possível salvar a correção. Tente de novo.'),
          },
        )
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground">Novo valor em litros</span>
        <input
          inputMode="numeric"
          value={liters}
          onChange={(event) => setLiters(event.target.value.replace(/\D/g, ''))}
          className="w-32 rounded-sm border border-border bg-surface px-3 py-2"
        />
      </label>
      <p className="text-muted-foreground text-sm">
        Para remover a coleta, registre 0. Nada é apagado.
      </p>
      <div className="flex gap-2">
        {/* An empty field is an unfinished thought, and `Number('') === 0` is the DELETION of the
            collection — absence of a choice must never reach a destructive operation. */}
        <button
          type="submit"
          disabled={correct.isPending || liters === ''}
          className="rounded-pill bg-primary px-4 py-2 font-medium text-surface"
        >
          Salvar correção
        </button>
        <button type="button" onClick={onDone} className="px-4 py-2">
          Cancelar
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </form>
  )
}

/** One day of one route, as the dairy reads and repairs it. */
export function RunDetail() {
  const { id = '' } = useParams<{ id: string }>()
  const { data: detail, isLoading, isError } = useRun(id)
  const [correcting, setCorrecting] = useState<string | null>(null)
  /** Finalise/reopen have no form of their own, so their refusal needs a place to be said. */
  const [statusError, setStatusError] = useState<string | null>(null)
  const finalize = useFinalizeRun()
  const reopen = useReopenRun()

  /* A failed read must not be an eternal "Carregando..." — the run detail is where corrections
     happen, and a silent failure would quietly block the day's repairs. */
  if (isError) return <p className="text-destructive">Não foi possível carregar a coleta.</p>
  if (isLoading || !detail) return <p className="text-muted-foreground">Carregando...</p>

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">
            {new Date(`${detail.collection_date}T00:00:00`).toLocaleDateString('pt-BR')}
          </span>
          <h1 className="font-semibold text-2xl">{detail.route.name}</h1>
          <span className="text-muted-foreground text-sm">{detail.driver.name}</span>
          <span className="text-muted-foreground text-sm">
            {detail.reopened ? 'Reaberta' : STATUS_LABEL[detail.status]} ·{' '}
            {detail.delivery === 'delivered' ? 'Entregue' : 'Entrega pendente'}
          </span>
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className="font-semibold text-2xl">{detail.total_liters} L</span>
          <span className="text-muted-foreground text-sm">
            {detail.recorded_count} registrados · {detail.pending_count} pendentes
          </span>
          {/* `disabled` while in flight is a REENTRANCY guard, not decoration: without it a double
              click on a slow network fires two finalisations. The correction form guards the same
              way, and both writes now say so when the server refuses them. */}
          {detail.status === 'in_progress' ? (
            <button
              type="button"
              disabled={finalize.isPending}
              onClick={() => {
                setStatusError(null)
                finalize.mutate(id, {
                  onError: () =>
                    setStatusError('Não foi possível finalizar a coleta. Tente de novo.'),
                })
              }}
              className="rounded-pill bg-primary px-4 py-2 font-medium text-surface disabled:opacity-50"
            >
              Finalizar coleta
            </button>
          ) : (
            <button
              type="button"
              disabled={reopen.isPending}
              onClick={() => {
                setStatusError(null)
                reopen.mutate(id, {
                  onError: () =>
                    setStatusError('Não foi possível reabrir a coleta. Tente de novo.'),
                })
              }}
              className="rounded-pill border border-border px-4 py-2 font-medium disabled:opacity-50"
            >
              Reabrir coleta
            </button>
          )}
          {statusError ? (
            <p role="alert" className="text-destructive text-sm">
              {statusError}
            </p>
          ) : null}
        </div>
      </header>

      {detail.localities.map((locality) => (
        <div
          key={locality.locality_id}
          className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-medium">{locality.locality_name}</h2>
            <span className="text-muted-foreground text-sm">
              {locality.visited ? `${locality.subtotal_liters} L` : 'Não visitada'}
            </span>
          </div>
          <ul className="flex flex-col gap-2">
            {locality.producers.map((producer) => (
              <li key={producer.producer_id} aria-label={producer.name} className="flex flex-col">
                <div className="flex items-center justify-between gap-4">
                  <span>{producer.name}</span>
                  <div className="flex items-center gap-3">
                    <span className={producer.liters === null ? 'text-muted-foreground' : ''}>
                      {producer.liters === null ? 'Não registrado' : `${producer.liters} L`}
                    </span>
                    {producer.replaced ? (
                      <span className="text-muted-foreground text-sm">valor do laticínio</span>
                    ) : null}
                    {producer.entry_id ? (
                      <button
                        type="button"
                        onClick={() => setCorrecting(producer.producer_id)}
                        className="text-primary text-sm"
                      >
                        Corrigir {producer.name}
                      </button>
                    ) : null}
                  </div>
                </div>
                {correcting === producer.producer_id ? (
                  <CorrectionForm row={producer} onDone={() => setCorrecting(null)} />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {detail.loose_entries.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-4">
          <h2 className="font-medium">Coletas fora da rota</h2>
          {detail.loose_entries.map((loose) => (
            <div key={loose.entry_id} className="flex items-center justify-between gap-4">
              <span>{loose.note ?? 'Sem identificação'}</span>
              <span className="text-muted-foreground text-sm">
                {loose.liters} L ·{' '}
                {/* Its own element: this is the C6 rule told to the operator — the litres exist and
                    deliberately do NOT count until someone says whose they are — not punctuation. */}
                <span>{loose.producer_id ? 'Vinculada' : 'Fora do total até ser vinculada'}</span>
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  )
}
