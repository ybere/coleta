import {
  type ConflictsResult,
  type CorrectEntry,
  conflictsClientQuery,
  conflictsResult,
  correctEntry,
  type LooseEntriesResult,
  looseEntriesClientQuery,
  looseEntriesResult,
  type RecordEntry,
  type RecordLooseEntry,
  type ResolveConflict,
  type ResolveLooseEntry,
  type RunDetailResult,
  type RunsListParams,
  type RunsListResult,
  recordEntry,
  recordLooseEntry,
  resolveConflict,
  resolveLooseEntry,
  runDetailResult,
  runsListClientQuery,
  runsListResult,
  type SetRunDelivery,
  type StartRun,
  setRunDelivery,
  startRun,
} from '@coleta/contracts'
import type { Http } from './http'

/**
 * Every write that belongs to a run answers with the run detail, so a caller never needs a follow-up
 * read; a resolution answers the queue it changed. A domain refusal arrives as a thrown SdkError
 * carrying `problem.code`, never as a status field a caller could forget to inspect (ADR-0008).
 */
export function createCollectionClient(http: Http) {
  return {
    startRun: async (input: StartRun): Promise<RunDetailResult> =>
      http.post('/v1/collection/runs', startRun.parse(input), runDetailResult),
    recordEntry: async (runId: string, input: RecordEntry): Promise<RunDetailResult> =>
      http.post(`/v1/collection/runs/${runId}/entries`, recordEntry.parse(input), runDetailResult),
    recordLooseEntry: async (runId: string, input: RecordLooseEntry): Promise<RunDetailResult> =>
      http.post(
        `/v1/collection/runs/${runId}/loose-entries`,
        recordLooseEntry.parse(input),
        runDetailResult,
      ),
    finalize: async (runId: string): Promise<RunDetailResult> =>
      http.post(`/v1/collection/runs/${runId}/finalization`, undefined, runDetailResult),
    reopen: async (runId: string): Promise<RunDetailResult> =>
      http.post(`/v1/collection/runs/${runId}/reopening`, undefined, runDetailResult),
    setDelivery: async (runId: string, input: SetRunDelivery): Promise<RunDetailResult> =>
      http.put(
        `/v1/collection/runs/${runId}/delivery`,
        setRunDelivery.parse(input),
        runDetailResult,
      ),

    correctEntry: async (entryId: string, input: CorrectEntry): Promise<RunDetailResult> =>
      http.post(
        `/v1/collection/entries/${entryId}/corrections`,
        correctEntry.parse(input),
        runDetailResult,
      ),
    resolveConflict: async (input: ResolveConflict): Promise<ConflictsResult> =>
      http.post('/v1/collection/resolutions', resolveConflict.parse(input), conflictsResult),
    resolveLooseEntry: async (
      entryId: string,
      input: ResolveLooseEntry,
    ): Promise<LooseEntriesResult> =>
      http.post(
        `/v1/collection/loose-entries/${entryId}/resolution`,
        resolveLooseEntry.parse(input),
        looseEntriesResult,
      ),

    runs: async (query: RunsListParams = {}): Promise<RunsListResult> =>
      http.get('/v1/collection/runs', runsListClientQuery.parse(query), runsListResult),
    run: async (runId: string): Promise<RunDetailResult> =>
      http.get(`/v1/collection/runs/${runId}`, undefined, runDetailResult),
    conflicts: async (query: { cursor?: string; limit?: number } = {}): Promise<ConflictsResult> =>
      http.get('/v1/collection/conflicts', conflictsClientQuery.parse(query), conflictsResult),
    looseEntries: async (
      query: { cursor?: string; limit?: number } = {},
    ): Promise<LooseEntriesResult> =>
      http.get(
        '/v1/collection/loose-entries',
        looseEntriesClientQuery.parse(query),
        looseEntriesResult,
      ),
  }
}
export type CollectionClient = ReturnType<typeof createCollectionClient>
