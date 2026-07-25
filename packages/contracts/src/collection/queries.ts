import { z } from 'zod'
import { cursorParams, paginated } from '../common/envelope'
import { uuidV7 } from '../common/ids'
import { collectionDate } from './commands'

const clientLimit = z.number().int().positive().max(200).optional()
const person = z.object({ id: uuidV7, name: z.string() })
const runStatus = z.enum(['in_progress', 'finalized'])
const delivery = z.enum(['pending', 'delivered'])

// --- GET /v1/collection/runs (the day list) ---
export const runsListQuery = cursorParams.extend({
  date: collectionDate.optional(),
  route_id: uuidV7.optional(),
  status: runStatus.optional(),
})
export const runSummary = z.object({
  run_id: uuidV7,
  collection_date: collectionDate,
  status: runStatus,
  /** True once the admin has reopened it — the panel says "reaberta" (#21), never a version number. */
  reopened: z.boolean(),
  delivery,
  route: person,
  driver: person,
  total_liters: z.number().int().nonnegative(),
  recorded_count: z.number().int().nonnegative(),
  producers_total: z.number().int().nonnegative(),
})
export const runsListResult = paginated(runSummary)
export const runsListClientQuery = z.object({
  date: collectionDate.optional(),
  route_id: uuidV7.optional(),
  status: runStatus.optional(),
  cursor: z.string().optional(),
  limit: clientLimit,
})

// --- GET /v1/collection/runs/{id} (tela 10 read model, plus the admin's correction surface) ---
const runProducerRow = z.object({
  producer_id: uuidV7,
  /** The name FROZEN in the snapshot — renaming a producer must not rewrite an old run. */
  name: z.string(),
  /** null = not recorded. Never conflated with 0, which is a deliberate "coletado · 0 L" (F3). */
  liters: z.number().int().nonnegative().nullable(),
  /** The event that currently holds the value — what a correction supersedes. */
  entry_id: uuidV7.nullable(),
  /** The run's own measurement was replaced (a correction, or a conflict the dairy resolved). */
  replaced: z.boolean(),
})
export const runDetailResult = z.object({
  run_id: uuidV7,
  collection_date: collectionDate,
  status: runStatus,
  reopened: z.boolean(),
  finalized_at: z.string().nullable(),
  delivery,
  route: person,
  driver: person,
  total_liters: z.number().int().nonnegative(),
  recorded_count: z.number().int().nonnegative(),
  pending_count: z.number().int().nonnegative(),
  localities: z.array(
    z.object({
      locality_id: uuidV7,
      locality_name: z.string(),
      subtotal_liters: z.number().int().nonnegative(),
      visited: z.boolean(),
      producers: z.array(runProducerRow),
    }),
  ),
  loose_entries: z.array(
    z.object({
      entry_id: uuidV7,
      liters: z.number().int().nonnegative(),
      note: z.string().nullable(),
      occurred_at: z.string(),
      /** Null while the admin has not decided; set once the litres were attributed (C6). */
      producer_id: uuidV7.nullable(),
    }),
  ),
})

// --- GET /v1/collection/conflicts (tela 26) ---
// Flat and newest-first; the WEB groups by day into independent action blocks. Structure here, copy there.
export const conflictsQuery = cursorParams
export const conflictItem = z.object({
  collection_date: collectionDate,
  producer: person,
  locality_name: z.string(),
  measurements: z.array(
    z.object({
      entry_id: uuidV7,
      liters: z.number().int().nonnegative(),
      /**
       * Null when the part belongs to NO run — a conflict resolution the dairy typed (F9). It counts as
       * a part of its own, so a late entry from a third run re-opens the pair; dropping it from the list
       * to keep `driver` non-null would make the list contradict `pending_total`.
       */
      driver: person.nullable(),
      route_name: z.string().nullable(),
      recorded_at: z.string(),
    }),
  ),
})
export const conflictsResult = paginated(conflictItem).extend({
  /** Badge counter — the number of open conflicts, NOT pagination metadata. */
  pending_total: z.number().int().nonnegative(),
})
export const conflictsClientQuery = z.object({ cursor: z.string().optional(), limit: clientLimit })

// --- GET /v1/collection/loose-entries (tela 27) ---
export const looseEntriesQuery = cursorParams
export const looseEntryItem = z.object({
  entry_id: uuidV7,
  liters: z.number().int().positive(),
  collection_date: collectionDate,
  occurred_at: z.string(),
  note: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  locality_name: z.string().nullable(),
  driver: person,
  route: person,
})
export const looseEntriesResult = paginated(looseEntryItem).extend({
  pending_total: z.number().int().nonnegative(),
  /** "X L fora do total" — the badge tela 27 shows above the queue. */
  pending_liters: z.number().int().nonnegative(),
})
export const looseEntriesClientQuery = z.object({
  cursor: z.string().optional(),
  limit: clientLimit,
})

export type RunsListParams = z.infer<typeof runsListClientQuery>
export type RunSummary = z.infer<typeof runSummary>
export type RunsListResult = z.infer<typeof runsListResult>
export type RunDetailResult = z.infer<typeof runDetailResult>
export type ConflictItem = z.infer<typeof conflictItem>
export type ConflictsResult = z.infer<typeof conflictsResult>
export type LooseEntryItem = z.infer<typeof looseEntryItem>
export type LooseEntriesResult = z.infer<typeof looseEntriesResult>
