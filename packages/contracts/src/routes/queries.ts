import { z } from 'zod'
import { cursorParams, paginated } from '../common/envelope'
import { uuidV7 } from '../common/ids'
import { qualityTest, weekday } from './commands'

const clientLimit = z.number().int().positive().max(200).optional()
const person = z.object({ id: uuidV7, name: z.string() })
const localityOption = z.object({
  id: uuidV7,
  name: z.string(),
  producers_count: z.number().int().nonnegative(),
})

// --- routes/list (tela 24) ---
export const routesListQuery = cursorParams.extend({
  weekday: weekday.optional(),
  driver_id: uuidV7.optional(),
})
export const routeSummary = z.object({
  route_id: uuidV7,
  name: z.string(),
  weekday,
  driver: person,
  localities_count: z.number().int().nonnegative(),
  producers_count: z.number().int().nonnegative(),
  quality_active: z.boolean(),
})
// active_total is a UI counter (the "X rotas ativas" badge) — NOT pagination metadata.
export const routesListResult = paginated(routeSummary).extend({
  active_total: z.number().int().nonnegative(),
})
export const routesListClientQuery = z.object({
  weekday: weekday.optional(),
  driver_id: uuidV7.optional(),
  cursor: z.string().optional(),
  limit: clientLimit,
})

// --- routes/editor (tela 25) — options universe; with route_id, also the current model state ---
export const routeEditorQuery = z.object({ route_id: uuidV7.optional() })
export const routeEditorResult = z.object({
  route: z
    .object({
      route_id: uuidV7,
      name: z.string(),
      weekday,
      driver_id: uuidV7,
      substitute_driver_id: uuidV7.nullable(),
      locality_ids: z.array(uuidV7),
      quality: z.object({ tests: z.array(qualityTest) }),
    })
    .optional(),
  weekday_options: z.array(weekday),
  available_drivers: z.array(person),
  localities: z.array(localityOption),
})

// --- routes/model (tela 29, model cards) ---
export const routeModelQuery = z.object({ route_id: uuidV7 })
export const routeModelResult = z.object({
  name: z.string(),
  weekday,
  driver: person,
  substitute_driver: person.optional(),
  localities: z.array(localityOption),
  quality: z.object({ active: z.boolean(), tests: z.array(qualityTest) }),
})

// --- routes/changelog (tela 29, "O que mudou nesta rota") ---
// Structured items — the client assembles the human sentence (copy/i18n stays out of the API).
export const routeChangelogQuery = cursorParams.extend({ route_id: uuidV7 })
export const routeChangelogItem = z.object({
  type: z.enum(['add', 'remove', 'init']),
  locality_name: z.string().optional(),
  date: z.string(), // ISO timestamp of the version this item derives from
})
export const routeChangelogResult = paginated(routeChangelogItem)
export const routeChangelogClientQuery = z.object({
  route_id: uuidV7,
  cursor: z.string().optional(),
  limit: clientLimit,
})

// --- routes/roster (snapshot source for Coleta) ---
// `date` is part of the contract signature but resolution always reads the CURRENT composition:
// a started run reads its own frozen snapshot, so historical resolution is never needed.
export const routeRosterQuery = z.object({
  route_id: uuidV7,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD'),
})
export const routeRosterResult = z.object({
  producers: z.array(
    z.object({
      producer_id: uuidV7,
      name: z.string(),
      locality_id: uuidV7,
      locality_name: z.string(),
      active: z.boolean(),
    }),
  ),
})

export type RoutesListParams = z.infer<typeof routesListClientQuery>
export type RouteSummary = z.infer<typeof routeSummary>
export type RoutesListResult = z.infer<typeof routesListResult>
export type RouteEditorQuery = z.infer<typeof routeEditorQuery>
export type RouteEditorResult = z.infer<typeof routeEditorResult>
export type RouteModelResult = z.infer<typeof routeModelResult>
export type RouteChangelogItem = z.infer<typeof routeChangelogItem>
export type RouteChangelogResult = z.infer<typeof routeChangelogResult>
export type RouteRosterQuery = z.infer<typeof routeRosterQuery>
export type RouteRosterResult = z.infer<typeof routeRosterResult>
