/**
 * The parts a (producer, date) pair currently consists of — what "two or more current values from
 * different sources" is counted over, here and in the conflicts query (T7). It lives in its own file
 * because a rule that decides which measurement is real must not exist twice.
 *
 * A RUN contributes exactly one part: inside a run the driver corrects by recording again, so the
 * greatest id wins (tela 06). An event that belongs to NO run — a conflict resolution — is a part of
 * its own: it is nobody's measurement, there is no sibling to reduce it against, and folding every
 * run-less event into one group would silently collapse two independent decisions into one.
 *
 * The parts come back flat. A Map keyed by "the run id, or the event's own id when it has no run"
 * would invite a caller to read meaning into a key that carries two different meanings.
 */
export function currentParts<T extends { id: string; runId: string | null }>(rows: T[]): T[] {
  const perRun = new Map<string, T>()
  const runless: T[] = []
  for (const row of rows) {
    if (row.runId === null) {
      runless.push(row)
      continue
    }
    const current = perRun.get(row.runId)
    if (!current || row.id > current.id) perRun.set(row.runId, row)
  }
  return [...perRun.values(), ...runless]
}
