import { z } from 'zod'
import { cursorParams, paginated } from '../common/envelope'
import { uuidV7 } from '../common/ids'

/** Strict boolean for query strings ('true'|'false' -> boolean). Avoids z.coerce.boolean's "false"->true trap. */
const booleanParam = z.enum(['true', 'false']).transform((v) => v === 'true')

// --- catalog/producers (list) ---
export const producersQuery = cursorParams.extend({
  search: z.string().optional(),
  locality_id: uuidV7.optional(),
  active: booleanParam.optional(),
  unlinked: booleanParam.optional(),
})
export const producerListItem = z.object({
  producer_id: uuidV7,
  name: z.string(),
  locality: z.object({ id: uuidV7, name: z.string() }),
  active: z.boolean(),
})
// active_total is a UI counter (NOT pagination metadata) returned alongside the page.
export const producersResult = paginated(producerListItem).extend({
  active_total: z.number().int().nonnegative(),
})

// --- catalog/producer (detail) ---
export const producerQuery = z.object({ producer_id: uuidV7 })
export const producerDetail = z.object({
  producer_id: uuidV7,
  name: z.string(),
  locality_id: uuidV7,
  locality_name: z.string(),
  phone: z.string().optional(),
  active: z.boolean(),
})

// --- catalog/localities (list) ---
export const localitiesQuery = cursorParams.extend({
  include_count: booleanParam.optional(),
})
export const localityListItem = z.object({
  locality_id: uuidV7,
  name: z.string(),
  producers_count: z.number().int().nonnegative().optional(),
})
export const localitiesResult = paginated(localityListItem)

// --- client-input query schemas ---
// The *Query schemas above parse SERVER-side URL strings (booleanParam expects 'true'|'false'). Clients
// (the SDK) hold native booleans, so they validate input with these mirror schemas before serializing —
// the http layer turns booleans into the correct 'true'/'false' URL representation.
const clientLimit = z.number().int().positive().max(200).optional()
export const producersClientQuery = z.object({
  search: z.string().optional(),
  locality_id: uuidV7.optional(),
  active: z.boolean().optional(),
  unlinked: z.boolean().optional(),
  cursor: z.string().optional(),
  limit: clientLimit,
})
export const localitiesClientQuery = z.object({
  include_count: z.boolean().optional(),
  cursor: z.string().optional(),
  limit: clientLimit,
})

// --- catalog/locality (detail) ---
export const localityQuery = z.object({ locality_id: uuidV7 })
export const localityDetail = z.object({
  locality_id: uuidV7,
  name: z.string(),
  address: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  linked_producers: z.array(z.object({ producer_id: uuidV7, name: z.string() })),
})

export type ProducersQuery = z.infer<typeof producersQuery>
export type ProducerListItem = z.infer<typeof producerListItem>
export type ProducersResult = z.infer<typeof producersResult>
export type ProducerDetail = z.infer<typeof producerDetail>
export type LocalitiesQuery = z.infer<typeof localitiesQuery>
export type LocalityListItem = z.infer<typeof localityListItem>
export type LocalitiesResult = z.infer<typeof localitiesResult>
export type ProducersClientQuery = z.infer<typeof producersClientQuery>
export type LocalitiesClientQuery = z.infer<typeof localitiesClientQuery>
export type LocalityDetail = z.infer<typeof localityDetail>
