import { z } from 'zod'
import { uuidV7 } from '../common/ids'

const name = z.string().min(1)

export const weekday = z.enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'])
export const qualityTestType = z.enum(['temperature', 'alizarol', 'ph'])
export const qualityEvidence = z.enum(['none', 'photo', 'video'])
export const qualityTest = z.object({
  type: qualityTestType,
  enabled: z.boolean(),
  evidence: qualityEvidence,
})
/** The full desired set — configure-quality replaces, never patches. One entry per type at most. */
const qualityTests = z
  .array(qualityTest)
  .refine((tests) => new Set(tests.map((t) => t.type)).size === tests.length, {
    message: 'duplicate test type',
  })

// create — the route model in its initial state (implicit first version, reason: init). `id` IS the route_id.
export const createRoute = z.object({
  id: uuidV7,
  name,
  weekday,
  driver_id: uuidV7,
  substitute_driver_id: uuidV7.optional(),
  locality_ids: z.array(uuidV7),
  quality: z.object({ tests: qualityTests }),
})

// describe — NON-VERSIONING attribute patch. Per contract, `id` IS the route_id.
// substitute_driver_id: absent = untouched, explicit null = cleared.
export const describeRoute = z.object({
  id: uuidV7, // = route_id
  name: name.optional(),
  weekday: weekday.optional(),
  driver_id: uuidV7.optional(),
  substitute_driver_id: uuidV7.nullable().optional(),
})

// compose-localities — VERSIONING. Payload is the TARGET set; the server diffs against the current
// composition. `id` is the event id.
export const composeRouteLocalities = z.object({
  id: uuidV7,
  route_id: uuidV7,
  locality_ids: z.array(uuidV7),
})

// configure-quality — NON-VERSIONING. Replaces the whole test set. `id` is the event id.
export const configureRouteQuality = z.object({
  id: uuidV7,
  route_id: uuidV7,
  tests: qualityTests,
})

export const routesCommands = {
  'routes/create': createRoute,
  'routes/describe': describeRoute,
  'routes/compose-localities': composeRouteLocalities,
  'routes/configure-quality': configureRouteQuality,
} as const

export type Weekday = z.infer<typeof weekday>
export type QualityTestType = z.infer<typeof qualityTestType>
export type QualityEvidence = z.infer<typeof qualityEvidence>
export type QualityTest = z.infer<typeof qualityTest>
export type CreateRoute = z.infer<typeof createRoute>
export type DescribeRoute = z.infer<typeof describeRoute>
export type ComposeRouteLocalities = z.infer<typeof composeRouteLocalities>
export type ConfigureRouteQuality = z.infer<typeof configureRouteQuality>
