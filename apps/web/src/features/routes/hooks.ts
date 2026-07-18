import type { QualityTestType, RoutesListParams, Weekday } from '@coleta/contracts'
import { useQuery } from '@tanstack/react-query'
import { useSdk } from '../../providers/app'

export const TEST_LABEL: Record<QualityTestType, string> = {
  temperature: 'Temperatura',
  alizarol: 'Alizarol',
  ph: 'pH',
}

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  monday: 'Segunda',
  tuesday: 'Terça',
  wednesday: 'Quarta',
  thursday: 'Quinta',
  friday: 'Sexta',
  saturday: 'Sábado',
}

export type RouteFilters = Pick<RoutesListParams, 'weekday' | 'driver_id'>

/** List route models for the admin screen. The query key stays stable per filter set. */
export function useRoutes(filters: RouteFilters = {}) {
  const sdk = useSdk()
  return useQuery({
    queryKey: ['routes', filters],
    queryFn: () => sdk.routes.list(filters),
  })
}

/**
 * Options universe for the editor (available drivers, localities, weekdays); with a route id it also
 * carries the current model state. `routeId === null` serves the creation screen.
 */
export function useRouteEditor(routeId: string | null) {
  const sdk = useSdk()
  return useQuery({
    queryKey: ['route-editor', routeId ?? 'new'],
    queryFn: () => sdk.routes.editor(routeId ? { route_id: routeId } : {}),
  })
}

/** Read-only projection of the route model (tela 29 cards). */
export function useRouteModel(routeId: string) {
  const sdk = useSdk()
  return useQuery({
    queryKey: ['route-model', routeId],
    queryFn: () => sdk.routes.model({ route_id: routeId }),
    enabled: Boolean(routeId),
  })
}

/** Composition history for the "O que mudou nesta rota" panel. */
export function useRouteChangelog(routeId: string) {
  const sdk = useSdk()
  return useQuery({
    queryKey: ['route-changelog', routeId],
    queryFn: () => sdk.routes.changelog({ route_id: routeId }),
    enabled: Boolean(routeId),
  })
}
