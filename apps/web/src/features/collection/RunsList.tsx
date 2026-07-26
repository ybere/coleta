import type { RunSummary } from '@coleta/contracts'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { STATUS_LABEL, today, useRuns } from './hooks'

/** "Reaberta" is the fact the admin cares about; the raw status is an implementation detail (#21). */
function statusLabel(run: RunSummary): string {
  return run.reopened ? 'Reaberta' : STATUS_LABEL[run.status]
}

/** The day's collections (the admin's entry point into a run). */
export function RunsList() {
  const [date, setDate] = useState(today())
  const { data, isLoading, isError } = useRuns({ date })

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold text-2xl">Coletas</h1>
          <span className="text-muted-foreground text-sm">
            {data?.items.length ?? 0} rotas neste dia
          </span>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">Dia</span>
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="rounded-sm border border-border bg-surface px-3 py-2"
          />
        </label>
      </header>

      {isLoading ? (
        <p className="text-muted-foreground">Carregando...</p>
      ) : /* A failed read is NOT an empty day: the admin acts on "nobody collected" — calls the driver,
             disputes the delivery — while the collections sit safely on the server. */
      isError ? (
        <p className="text-destructive">Não foi possível carregar as coletas deste dia.</p>
      ) : data && data.items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {data.items.map((run) => (
            <li
              key={run.run_id}
              className="flex items-center justify-between gap-4 rounded-sm border border-border bg-surface p-4"
            >
              <div className="flex flex-col gap-1">
                <Link to={`/collection/runs/${run.run_id}`} className="font-medium text-primary">
                  {run.route.name}
                </Link>
                <span className="text-muted-foreground text-sm">{run.driver.name}</span>
                <span className="text-muted-foreground text-sm">
                  {run.recorded_count} de {run.producers_total} produtores
                </span>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="font-semibold text-lg">{run.total_liters} L</span>
                <span className="rounded-pill bg-muted px-3 py-1 text-sm">{statusLabel(run)}</span>
                <span className="text-muted-foreground text-sm">
                  {run.delivery === 'delivered' ? 'Entregue' : 'Entrega pendente'}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Nenhuma coleta neste dia.</p>
      )}
    </section>
  )
}
