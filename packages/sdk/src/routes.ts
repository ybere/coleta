import {
  type CreateRoute,
  createRoute,
  type PatchRoute,
  patchRoute,
  type RouteChangelogResult,
  type RouteFormOptions,
  type RouteModelResult,
  type RouteRosterQuery,
  type RouteRosterResult,
  type RoutesListParams,
  type RoutesListResult,
  routeChangelogClientQuery,
  routeChangelogResult,
  routeFormOptions,
  routeModelResult,
  routeRosterQuery,
  routeRosterResult,
  routesListClientQuery,
  routesListResult,
  type SetRouteLocalities,
  type SetRouteQuality,
  setRouteLocalities,
  setRouteQuality,
} from '@coleta/contracts'
import type { Http } from './http'

export function createRoutesClient(http: Http) {
  return {
    create: async (input: CreateRoute): Promise<RouteModelResult> =>
      http.post('/v1/routes', createRoute.parse(input), routeModelResult),
    patch: async (id: string, input: PatchRoute): Promise<RouteModelResult> =>
      http.patch(`/v1/routes/${id}`, patchRoute.parse(input), routeModelResult),
    setLocalities: async (id: string, input: SetRouteLocalities): Promise<RouteModelResult> =>
      http.put(`/v1/routes/${id}/localities`, setRouteLocalities.parse(input), routeModelResult),
    setQuality: async (id: string, input: SetRouteQuality): Promise<RouteModelResult> =>
      http.put(`/v1/routes/${id}/quality`, setRouteQuality.parse(input), routeModelResult),

    list: async (query: RoutesListParams = {}): Promise<RoutesListResult> =>
      http.get('/v1/routes', routesListClientQuery.parse(query), routesListResult),
    /** The route itself. The edit screen fetches this and `formOptions` in parallel. */
    get: async (id: string): Promise<RouteModelResult> =>
      http.get(`/v1/routes/${id}`, undefined, routeModelResult),
    /** The universe the editor picks from — route-independent, so both create and edit use it. */
    formOptions: async (): Promise<RouteFormOptions> =>
      http.get('/v1/routes/form-options', undefined, routeFormOptions),
    changelog: async (
      id: string,
      query: { cursor?: string; limit?: number } = {},
    ): Promise<RouteChangelogResult> =>
      http.get(
        `/v1/routes/${id}/changelog`,
        routeChangelogClientQuery.parse(query),
        routeChangelogResult,
      ),
    roster: async (id: string, query: RouteRosterQuery): Promise<RouteRosterResult> =>
      http.get(`/v1/routes/${id}/roster`, routeRosterQuery.parse(query), routeRosterResult),
  }
}
export type RoutesClient = ReturnType<typeof createRoutesClient>
