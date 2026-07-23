import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import type { RouteFormValues } from './diff'
import { useRouteFormOptions, useRouteModel } from './hooks'
import { RouteForm } from './RouteForm'

export function RouteFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Two independent reads, in parallel: the universe the editor picks from, and — when editing — the
  // route itself. They used to arrive together, with the route duplicated in a second shape (ADR-0008).
  const { data: options, isLoading: loadingOptions } = useRouteFormOptions()
  const { data: model, isLoading: loadingRoute } = useRouteModel(id ?? null)

  function handleSaved() {
    queryClient.invalidateQueries({ queryKey: ['routes'] })
    queryClient.invalidateQueries({ queryKey: ['route-form-options'] })
    queryClient.invalidateQueries({ queryKey: ['route-model', id] })
    queryClient.invalidateQueries({ queryKey: ['route-changelog', id] })
    navigate('/routes')
  }

  if (loadingOptions || loadingRoute) {
    return <p className="text-muted-foreground">Carregando...</p>
  }

  // The editor's raw ids all come out of the model — which is why the API stopped sending them twice.
  const original: RouteFormValues | null =
    id && model
      ? {
          id,
          name: model.name,
          weekday: model.weekday,
          driver_id: model.driver.id,
          substitute_driver_id: model.substitute_driver?.id ?? null,
          locality_ids: model.localities.map((locality) => locality.id),
          tests: model.quality.tests,
        }
      : null

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-semibold text-2xl">{original ? 'Editar rota' : 'Nova rota'}</h1>
      <RouteForm
        route={original}
        drivers={options?.available_drivers ?? []}
        localities={options?.localities ?? []}
        onSaved={handleSaved}
      />
    </section>
  )
}
