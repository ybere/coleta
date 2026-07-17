import {
  type CommandResult,
  type ComposeRouteLocalities,
  type ConfigureRouteQuality,
  type CreateRoute,
  commandResult,
  composeRouteLocalities,
  configureRouteQuality,
  createRoute,
  type DescribeRoute,
  describeRoute,
  type RouteChangelogResult,
  type RouteEditorResult,
  type RouteModelResult,
  type RouteRosterQuery,
  type RouteRosterResult,
  type RoutesListParams,
  type RoutesListResult,
  routeChangelogClientQuery,
  routeChangelogResult,
  routeEditorQuery,
  routeEditorResult,
  routeModelQuery,
  routeModelResult,
  routeRosterQuery,
  routeRosterResult,
  routesListClientQuery,
  routesListResult,
} from '@coleta/contracts'
import type { Http } from './http'

export function createRoutesClient(http: Http) {
  return {
    create: async (input: CreateRoute): Promise<CommandResult> =>
      http.post('/v1/routes/create', createRoute.parse(input), commandResult),
    describe: async (input: DescribeRoute): Promise<CommandResult> =>
      http.post('/v1/routes/describe', describeRoute.parse(input), commandResult),
    composeLocalities: async (input: ComposeRouteLocalities): Promise<CommandResult> =>
      http.post(
        '/v1/routes/compose-localities',
        composeRouteLocalities.parse(input),
        commandResult,
      ),
    configureQuality: async (input: ConfigureRouteQuality): Promise<CommandResult> =>
      http.post('/v1/routes/configure-quality', configureRouteQuality.parse(input), commandResult),
    list: async (query: RoutesListParams = {}): Promise<RoutesListResult> =>
      http.get('/v1/routes/list', routesListClientQuery.parse(query), routesListResult),
    editor: async (query: { route_id?: string } = {}): Promise<RouteEditorResult> =>
      http.get('/v1/routes/editor', routeEditorQuery.parse(query), routeEditorResult),
    model: async (query: { route_id: string }): Promise<RouteModelResult> =>
      http.get('/v1/routes/model', routeModelQuery.parse(query), routeModelResult),
    changelog: async (query: {
      route_id: string
      cursor?: string
      limit?: number
    }): Promise<RouteChangelogResult> =>
      http.get(
        '/v1/routes/changelog',
        routeChangelogClientQuery.parse(query),
        routeChangelogResult,
      ),
    roster: async (query: RouteRosterQuery): Promise<RouteRosterResult> =>
      http.get('/v1/routes/roster', routeRosterQuery.parse(query), routeRosterResult),
  }
}
export type RoutesClient = ReturnType<typeof createRoutesClient>
