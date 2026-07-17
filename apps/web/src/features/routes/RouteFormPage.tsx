import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import type { RouteFormValues } from './diff'
import { useRouteEditor } from './hooks'
import { RouteForm } from './RouteForm'

export function RouteFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data, isLoading } = useRouteEditor(id ?? null)

  function handleSaved() {
    queryClient.invalidateQueries({ queryKey: ['routes'] })
    queryClient.invalidateQueries({ queryKey: ['route-editor'] })
    queryClient.invalidateQueries({ queryKey: ['route-model', id] })
    queryClient.invalidateQueries({ queryKey: ['route-changelog', id] })
    navigate('/routes')
  }

  if (id && isLoading) {
    return <p className="text-muted">Carregando...</p>
  }

  const editorRoute = data?.route
  const original: RouteFormValues | null = editorRoute
    ? {
        id: editorRoute.route_id,
        name: editorRoute.name,
        weekday: editorRoute.weekday,
        driver_id: editorRoute.driver_id,
        substitute_driver_id: editorRoute.substitute_driver_id,
        locality_ids: editorRoute.locality_ids,
        tests: editorRoute.quality.tests,
      }
    : null

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-semibold text-2xl">{original ? 'Editar rota' : 'Nova rota'}</h1>
      <RouteForm
        route={original}
        drivers={data?.available_drivers ?? []}
        localities={data?.localities ?? []}
        onSaved={handleSaved}
      />
    </section>
  )
}
