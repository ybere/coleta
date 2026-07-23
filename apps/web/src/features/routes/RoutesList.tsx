import type { Weekday } from '@coleta/contracts'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useRouteFormOptions, useRoutes, WEEKDAY_LABEL } from './hooks'

const WEEKDAYS = Object.keys(WEEKDAY_LABEL) as Weekday[]

export function RoutesList() {
  const navigate = useNavigate()
  const [weekday, setWeekday] = useState<Weekday | ''>('')
  const [driverId, setDriverId] = useState('')
  const { data, isLoading } = useRoutes({
    ...(weekday ? { weekday } : {}),
    ...(driverId ? { driver_id: driverId } : {}),
  })
  // The editor's options universe is a resource of its own now — reused here for the driver filter.
  const { data: options } = useRouteFormOptions()

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="font-semibold text-2xl">Rotas</h1>
        <div className="flex items-center gap-3">
          {data ? (
            <span className="rounded-pill bg-primary-wash px-3 py-1 font-medium text-primary-ink text-sm">
              {data.active_total} rotas ativas
            </span>
          ) : null}
          <Link
            to="/routes/new"
            className="rounded-sm bg-primary px-4 py-2 font-medium text-surface"
          >
            Nova rota
          </Link>
        </div>
      </header>

      <div className="flex gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">Dia da semana</span>
          <select
            aria-label="Dia da semana"
            value={weekday}
            onChange={(event) => setWeekday(event.target.value as Weekday | '')}
            className="rounded-sm border border-border px-3 py-2"
          >
            <option value="">Todos</option>
            {WEEKDAYS.map((day) => (
              <option key={day} value={day}>
                {WEEKDAY_LABEL[day]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">Motorista</span>
          <select
            aria-label="Motorista"
            value={driverId}
            onChange={(event) => setDriverId(event.target.value)}
            className="rounded-sm border border-border px-3 py-2"
          >
            <option value="">Todos</option>
            {(options?.available_drivers ?? []).map((driver) => (
              <option key={driver.id} value={driver.id}>
                {driver.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Carregando...</p>
      ) : data && data.items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {data.items.map((route) => (
            <li key={route.route_id}>
              <button
                type="button"
                onClick={() => navigate(`/routes/${route.route_id}`)}
                className="flex w-full items-center justify-between rounded-sm border border-border bg-surface px-4 py-3 text-left"
              >
                <span className="flex flex-col">
                  <span className="text-muted-foreground text-sm">
                    {WEEKDAY_LABEL[route.weekday]}
                  </span>
                  <span className="font-medium text-foreground">{route.name}</span>
                  <span className="text-muted-foreground text-sm">{route.driver.name}</span>
                </span>
                <span className="flex items-center gap-3">
                  {route.quality_active ? (
                    <span className="rounded-pill bg-primary-wash px-3 py-1 text-primary-ink text-sm">
                      Qualidade
                    </span>
                  ) : null}
                  <span className="text-muted-foreground text-sm">
                    {route.localities_count} localidades · {route.producers_count} produtores
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Nenhuma rota encontrada</p>
      )}
    </section>
  )
}
