import { z } from 'zod'
import { uuidV7 } from '../common/ids'

const name = z.string().min(1)
const optionalName = z.string().min(1).optional() // when present, must be non-empty
const phone = z.string().optional()
const lat = z.number().min(-90).max(90).optional()
const lng = z.number().min(-180).max(180).optional()

// create-producer — VERSIONS the destination locality. `id` is the new producer id.
export const createProducer = z.object({
  id: uuidV7,
  name,
  locality_id: uuidV7,
  phone,
  active: z.boolean().default(true),
})

// describe-producer — NON-VERSIONING. Per contract, `id` IS the producer_id.
export const describeProducer = z.object({
  id: uuidV7, // = producer_id
  name: optionalName,
  phone,
})

// move-producer — VERSIONS A (origin, derived by server) and B (to_locality_id). `id` is the event id.
export const moveProducer = z.object({
  id: uuidV7,
  producer_id: uuidV7,
  to_locality_id: uuidV7,
})

// set-producer-active — VERSIONS the locality (enters/leaves effective composition). `id` is the event id.
export const setProducerActive = z.object({
  id: uuidV7,
  producer_id: uuidV7,
  active: z.boolean(),
})

// create-locality — genesis (v1, empty composition). `id` is the new locality id.
export const createLocality = z.object({
  id: uuidV7,
  name,
  address: z.string().optional(),
  lat,
  lng,
})

// describe-locality — NON-VERSIONING. Per contract, `id` IS the locality_id.
export const describeLocality = z.object({
  id: uuidV7, // = locality_id
  name: optionalName,
  address: z.string().optional(),
  lat,
  lng,
})

// set-locality-active — soft delete/restore. `id` is the event id. (Hard-reject rules live in the service.)
export const setLocalityActive = z.object({
  id: uuidV7,
  locality_id: uuidV7,
  active: z.boolean(),
})

/** action string (`<domain>/<action>`, = REST path without `/v1/`) -> payload schema. */
export const catalogCommands = {
  'catalog/create-producer': createProducer,
  'catalog/describe-producer': describeProducer,
  'catalog/move-producer': moveProducer,
  'catalog/set-producer-active': setProducerActive,
  'catalog/create-locality': createLocality,
  'catalog/describe-locality': describeLocality,
  'catalog/set-locality-active': setLocalityActive,
} as const

export type CreateProducer = z.infer<typeof createProducer>
export type DescribeProducer = z.infer<typeof describeProducer>
export type MoveProducer = z.infer<typeof moveProducer>
export type SetProducerActive = z.infer<typeof setProducerActive>
export type CreateLocality = z.infer<typeof createLocality>
export type DescribeLocality = z.infer<typeof describeLocality>
export type SetLocalityActive = z.infer<typeof setLocalityActive>
