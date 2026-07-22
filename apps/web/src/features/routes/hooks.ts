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
 * The universe the editor picks FROM — drivers, localities, weekdays. It does not depend on a route,
 * so the creation screen uses it alone and the edit screen fetches it alongside `useRouteModel`, in
 * parallel. It used to also carry the route being edited, in a second shape (ADR-0008).
 */
export function useRouteFormOptions() {
  const sdk = useSdk()
  return useQuery({
    queryKey: ['route-form-options'],
    queryFn: () => sdk.routes.formOptions(),
  })
}

/** The route itself — the canonical representation, and everything the editor needs about it. */
export function useRouteModel(routeId: string | null) {
  const sdk = useSdk()
  return useQuery({
    queryKey: ['route-model', routeId],
    queryFn: () => sdk.routes.get(routeId as string),
    enabled: Boolean(routeId),
  })
}

/** Composition history for the "O que mudou nesta rota" panel. */
export function useRouteChangelog(routeId: string) {
  const sdk = useSdk()
  return useQuery({
    queryKey: ['route-changelog', routeId],
    queryFn: () => sdk.routes.changelog(routeId),
    enabled: Boolean(routeId),
  })
}
