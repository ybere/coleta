import type { ConflictItem } from '@coleta/contracts'
import { useState } from 'react'
import { useConflicts, useResolveConflict } from './hooks'

/** One decision per producer: a measurement won, or the dairy typed its own value (F9). */
type Choice = { entryId: string } | { liters: string }

const keyOf = (item: ConflictItem) => `${item.collection_date}|${item.producer.id}`
const isDairy = (choice: Choice | undefined): choice is { liters: string } =>
  choice !== undefined && 'liters' in choice

/** The API ships conflicts flat; the day blocks are ours to assemble, and each one acts alone. */
function groupByDay(items: ConflictItem[]): [string, ConflictItem[]][] {
  const days = new Map<string, ConflictItem[]>()
  for (const item of items) {
    const day = days.get(item.collection_date) ?? []
    day.push(item)
    days.set(item.collection_date, day)
  }
  return [...days.entries()]
}

/** The conflicts queue (tela 26): the dairy decides, per (producer, day), which value is the truth. */
export function ConflictsQueue() {
  const { data, isLoading, isError } = useConflicts()
  const resolve = useResolveConflict()
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  /* Keyed by day: the blocks confirm independently, so an error may only ever speak about its own
     block — a refusal about 11/06 under the 09/06 button would send the admin to fix the wrong day. */
  const [errors, setErrors] = useState<Record<string, string>>({})

  /* A failed read must NOT borrow the reconciled sentence: "Tudo conciliado." is what sends the
     admin away, and an unresolved conflict is milk — and payment — attributed to the wrong producer. */
  if (isError) return <p className="text-destructive">Não foi possível carregar os conflitos.</p>
  if (isLoading || !data) return <p className="text-muted-foreground">Carregando...</p>
  if (data.items.length === 0) {
    return <p className="text-muted-foreground">Sem conflitos em aberto. Tudo conciliado.</p>
  }

  const confirmDay = (day: string, items: ConflictItem[]) => {
    // The titular measurement is the default, so a block with no interaction still resolves.
    const decisions = items.map((item) => ({
      item,
      choice: choices[keyOf(item)] ?? { entryId: item.measurements[0]?.entry_id ?? '' },
    }))
    if (decisions.some(({ choice }) => isDairy(choice) && choice.liters.trim() === '')) {
      setErrors((current) => ({
        ...current,
        [day]: 'Informe o valor do laticínio antes de confirmar',
      }))
      return
    }
    // Clear only THIS day's error: a message vanishing because the neighbour was fixed is the same
    // wrong-day confusion in reverse.
    setErrors(({ [day]: _cleared, ...rest }) => rest)
    for (const { item, choice } of decisions) {
      resolve.mutate({
        producerId: item.producer.id,
        date: item.collection_date,
        ...(isDairy(choice)
          ? { liters: Number(choice.liters) }
          : { sourceEntryId: choice.entryId }),
      })
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">Conflitos</h1>
        <span className="text-muted-foreground text-sm">
          {data.pending_total} produtores com mais de um registro. Nada é descartado sozinho.
        </span>
      </header>

      {groupByDay(data.items).map(([day, items]) => (
        <div key={day} className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">
              {new Date(`${day}T00:00:00`).toLocaleDateString('pt-BR')}
            </h2>
            <span className="text-muted-foreground text-sm">
              {items.length} produtores em conflito
            </span>
          </div>

          {items.map((item) => {
            const key = keyOf(item)
            const choice = choices[key] ?? { entryId: item.measurements[0]?.entry_id ?? '' }
            return (
              <div
                key={key}
                role="radiogroup"
                aria-label={item.producer.name}
                className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-4"
              >
                <div className="flex flex-col">
                  <span className="font-medium">{item.producer.name}</span>
                  <span className="text-muted-foreground text-sm">{item.locality_name}</span>
                </div>

                {item.measurements.map((measurement) => (
                  <label
                    key={measurement.entry_id}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-sm border border-border px-3 py-2"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={key}
                        aria-label={`${measurement.driver?.name ?? 'Laticínio'} · ${measurement.liters} L`}
                        checked={!isDairy(choice) && choice.entryId === measurement.entry_id}
                        onChange={() =>
                          setChoices((current) => ({
                            ...current,
                            [key]: { entryId: measurement.entry_id },
                          }))
                        }
                      />
                      <span>
                        {/* A run-less part IS the dairy's earlier resolution (F9): name the absence,
                            never hide the row — dropping it would contradict `pending_total`. */}
                        {measurement.driver?.name ?? 'Laticínio'} ·{' '}
                        {measurement.route_name ?? 'resolução anterior'}
                      </span>
                    </span>
                    <span className="font-medium">{measurement.liters} L</span>
                  </label>
                ))}

                <div className="flex items-center justify-between gap-3 rounded-sm border border-border border-dashed px-3 py-2">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name={key}
                      aria-label="Valor do laticínio"
                      checked={isDairy(choice)}
                      onChange={() =>
                        setChoices((current) => ({ ...current, [key]: { liters: '' } }))
                      }
                    />
                    <span>Valor do laticínio</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <span className="sr-only">Litros do laticínio</span>
                    <input
                      aria-label="Litros do laticínio"
                      inputMode="numeric"
                      value={isDairy(choice) ? choice.liters : ''}
                      onChange={(event) =>
                        setChoices((current) => ({
                          ...current,
                          [key]: { liters: event.target.value.replace(/\D/g, '') },
                        }))
                      }
                      className="w-24 rounded-sm border border-border bg-surface px-2 py-1"
                    />
                  </label>
                </div>
              </div>
            )
          })}

          {errors[day] ? <p className="text-destructive text-sm">{errors[day]}</p> : null}
          <button
            type="button"
            onClick={() => confirmDay(day, items)}
            className="self-start rounded-pill bg-primary px-4 py-2 font-medium text-surface"
          >
            Confirmar valores deste dia
          </button>
          <p className="text-muted-foreground text-sm">
            Gera um registro do laticínio que substitui os demais.
          </p>
        </div>
      ))}
    </section>
  )
}
