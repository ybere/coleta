import type { RunSummary, RunsListParams } from '@coleta/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { useAuth } from '../auth/AuthProvider'

const KEY = ['collection'] as const

/** The day the admin opens on. Local time: the dairy's day, not UTC's. */
export function today(): string {
  const now = new Date()
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export const STATUS_LABEL: Record<RunSummary['status'], string> = {
  in_progress: 'Em andamento',
  finalized: 'Finalizada',
}

export function useRuns(filters: RunsListParams) {
  const sdk = useSdk()
  // The company id is part of the key — a cache entry can never be served across tenants.
  const { company } = useAuth()
  return useQuery({
    queryKey: [...KEY, company?.company_id, 'runs', filters],
    queryFn: () => sdk.collection.runs(filters),
  })
}

export function useRun(runId: string) {
  const sdk = useSdk()
  const { company } = useAuth()
  return useQuery({
    queryKey: [...KEY, company?.company_id, 'run', runId],
    queryFn: () => sdk.collection.run(runId),
    enabled: Boolean(runId),
  })
}

export function useConflicts() {
  const sdk = useSdk()
  const { company } = useAuth()
  return useQuery({
    queryKey: [...KEY, company?.company_id, 'conflicts'],
    queryFn: () => sdk.collection.conflicts(),
  })
}

export function useLooseEntries() {
  const sdk = useSdk()
  const { company } = useAuth()
  return useQuery({
    queryKey: [...KEY, company?.company_id, 'loose'],
    queryFn: () => sdk.collection.looseEntries(),
  })
}

/**
 * Every collection command invalidates everything under `collection`: the ledger is one projection seen
 * from four angles, so a correction changes a run AND can empty a conflict, and a link changes a total
 * AND the loose queue. Invalidating the branch is both correct and cheaper to reason about than a map of
 * which write touches which screen.
 */
function useCollectionCommand<TInput, TOutput>(run: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export function useFinalizeRun() {
  const sdk = useSdk()
  return useCollectionCommand((runId: string) => sdk.collection.finalize(runId))
}

export function useReopenRun() {
  const sdk = useSdk()
  return useCollectionCommand((runId: string) => sdk.collection.reopen(runId))
}

export function useSetDelivery() {
  const sdk = useSdk()
  return useCollectionCommand((input: { runId: string; delivered: boolean }) =>
    sdk.collection.setDelivery(input.runId, { delivered: input.delivered }),
  )
}

/**
 * The id in the PATH is the entry being superseded; the `id` in the BODY is the uuidv7 of the correction
 * event itself. They are deliberately different — that is what makes a retried correction idempotent.
 */
export function useCorrectEntry() {
  const sdk = useSdk()
  return useCollectionCommand((input: { entryId: string; liters: number }) =>
    sdk.collection.correctEntry(input.entryId, { id: uuidv7(), liters: input.liters }),
  )
}

export function useResolveConflict() {
  const sdk = useSdk()
  return useCollectionCommand(
    (input: { producerId: string; date: string; sourceEntryId?: string; liters?: number }) =>
      sdk.collection.resolveConflict({
        id: uuidv7(),
        producer_id: input.producerId,
        collection_date: input.date,
        // Exactly one of the two, per the contract's refine: a measurement wins, or the dairy typed a value.
        ...(input.sourceEntryId !== undefined
          ? { source_entry_id: input.sourceEntryId }
          : { liters: input.liters }),
      }),
  )
}

/**
 * The action is DECLARED, never inferred from a missing producer: `discard` appends a superseding zero
 * that destroys the attribution (F10), so it may only ever be what the operator asked for. An unfinished
 * form — a select still on its empty `value=""` — must stay a `link` the server refuses, and the union
 * makes `tsc` demand the choice from every caller.
 */
export function useResolveLooseEntry() {
  const sdk = useSdk()
  return useCollectionCommand(
    (
      input:
        | { entryId: string; action: 'link'; producerId: string }
        | { entryId: string; action: 'discard' },
    ) =>
      sdk.collection.resolveLooseEntry(
        input.entryId,
        input.action === 'link'
          ? { id: uuidv7(), action: 'link', producer_id: input.producerId }
          : { id: uuidv7(), action: 'discard' },
      ),
  )
}
