import { z } from 'zod'
import { uuidV7 } from '../common/ids'

/** Whole litres only; a producer record may be 0 — "coletado · 0 L" is not "not visited" (F3/F7). */
const liters = z.number().int().nonnegative()

/**
 * The calendar day of the run — the descriptive half of the (company, route, date, driver) tuple (C7).
 * `z.iso.date()` checks the calendar, not just the shape: `2026-02-30` is refused HERE as a 400,
 * never by the Postgres `date` cast as a 500. It is encodable, so the response schemas may share it.
 */
export const collectionDate = z.iso.date()

/**
 * Request-side only — responses declare `z.string()` and the server formats with toISOString().
 * Strict ISO 8601 with a mandatory offset (`Z` or `±hh:mm`): the V8 fallback parser's accidents
 * (`"120"`, `"2026"`, `"Jan 5 2026"`) are refused, because `occurred_at` dates the event and feeds
 * the (producer, date) conflict grouping.
 */
const isoTimestamp = z.iso.datetime({ offset: true })

/**
 * POST /v1/collection/runs — starts a run. The CLIENT mints `id` (uuidv7) and it IS the run id, so a
 * retried start answers 200 with the existing run (ADR-0008). The server resolves the route's CURRENT
 * roster and FREEZES it as the run's snapshot; the driver is stamped from the token, never sent.
 *
 * There is deliberately no uniqueness on (company, route, date, driver): a substitute legitimately opens
 * a SECOND run for the same tuple, and that is a conflict for the admin to resolve, not a write to
 * refuse (C7).
 */
export const startRun = z.object({
  id: uuidV7,
  route_id: uuidV7,
  collection_date: collectionDate,
})

/**
 * POST /v1/collection/runs/{id}/entries — one immutable measurement for a producer OF THE SNAPSHOT.
 * A producer the snapshot does not carry is refused here; the field answer to that case is a loose
 * collection (F4). To correct, the driver records again — the projection takes the last (tela 06).
 */
export const recordEntry = z.object({
  id: uuidV7,
  producer_id: uuidV7,
  liters,
  occurred_at: isoTimestamp.optional(),
})

/**
 * POST /v1/collection/runs/{id}/loose-entries — a collection outside the snapshot (F4). It requires
 * more than zero (C6) and stays out of every total until the admin links it to a producer.
 */
export const recordLooseEntry = z.object({
  id: uuidV7,
  liters: z.number().int().positive(),
  note: z.string().min(1).optional(),
  locality_id: uuidV7.optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  occurred_at: isoTimestamp.optional(),
})

/**
 * POST /v1/collection/entries/{id}/corrections — the admin appends a value that SUPERSEDES the entry.
 * `liters: 0` IS the delete (#22): a collection is never erased, only replaced by a zero.
 */
export const correctEntry = z.object({ id: uuidV7, liters })

/**
 * POST /v1/collection/resolutions — resolves ONE conflict: the (producer, date) pair carrying two or
 * more current measurements from DIFFERENT runs (C3). Either a measurement wins (`source_entry_id`) or
 * the dairy types its own value (`liters`) — exactly one of the two (F9). The result is a single
 * origin=admin event that supersedes every measurement in the pair.
 */
export const resolveConflict = z
  .object({
    id: uuidV7,
    producer_id: uuidV7,
    collection_date: collectionDate,
    source_entry_id: uuidV7.optional(),
    liters: liters.optional(),
  })
  .refine((value) => (value.source_entry_id === undefined) !== (value.liters === undefined), {
    message: 'send exactly one of source_entry_id or liters',
  })

/**
 * POST /v1/collection/loose-entries/{id}/resolution — the admin's decision (F10). `link` attributes the
 * litres to a producer; `discard` appends a superseding zero that keeps the record readable and out of
 * every total. "Criar e vincular" is the client creating the producer first, then linking — no third
 * action, and no endpoint that could create a producer as a side effect of a collection.
 */
export const resolveLooseEntry = z.discriminatedUnion('action', [
  z.object({ id: uuidV7, action: z.literal('link'), producer_id: uuidV7 }),
  z.object({ id: uuidV7, action: z.literal('discard') }),
])

/** PUT /v1/collection/runs/{id}/delivery — the OPTIONAL milk delivery, after finalisation (F14). */
export const setRunDelivery = z.object({ delivered: z.boolean() })

export type StartRun = z.infer<typeof startRun>
export type RecordEntry = z.infer<typeof recordEntry>
export type RecordLooseEntry = z.infer<typeof recordLooseEntry>
export type CorrectEntry = z.infer<typeof correctEntry>
export type ResolveConflict = z.infer<typeof resolveConflict>
export type ResolveLooseEntry = z.infer<typeof resolveLooseEntry>
export type SetRunDelivery = z.infer<typeof setRunDelivery>
