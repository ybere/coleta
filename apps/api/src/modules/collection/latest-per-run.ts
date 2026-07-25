/** One measurement per run — inside a run the driver corrects by recording again (tela 06). */
export function latestPerRun<T extends { id: string; runId: string | null }>(
  rows: T[],
): Map<string, T> {
  const latest = new Map<string, T>()
  for (const row of rows) {
    if (row.runId === null) continue
    const current = latest.get(row.runId)
    if (!current || row.id > current.id) latest.set(row.runId, row)
  }
  return latest
}
