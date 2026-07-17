/**
 * Pure composition-versioning for Routes (decision #26), mirroring catalog/composition.ts.
 *
 * A route version stores the set of its member localities (`localityIds`). The compose-localities
 * command carries a TARGET set; a new version is emitted ONLY when the effective set changes.
 * Describe/configure-quality never touch the set -> never version (service enforces).
 *
 * No I/O: the service loads the current set, calls these, and persists the result.
 */

export interface RouteCompositionChange {
  added: string[]
  removed: string[]
  /** The new member set: current order preserved, additions appended — diffs stay readable. */
  localityIds: string[]
}

export interface RouteChangelogEntry {
  type: 'add' | 'remove' | 'init'
  localityId?: string
}

export function applyComposeLocalities(params: {
  current: string[]
  target: string[]
}): RouteCompositionChange | null {
  const target = [...new Set(params.target)]
  const added = target.filter((id) => !params.current.includes(id))
  const removed = params.current.filter((id) => !target.includes(id))
  if (added.length === 0 && removed.length === 0) return null
  const localityIds = [...params.current.filter((id) => !removed.includes(id)), ...added]
  return { added, removed, localityIds }
}

/** Derives the human-changelog entries of ONE version against its predecessor (null = genesis). */
export function diffVersions(previous: string[] | null, current: string[]): RouteChangelogEntry[] {
  if (previous === null) return [{ type: 'init' }]
  return [
    ...current
      .filter((id) => !previous.includes(id))
      .map((id) => ({ type: 'add' as const, localityId: id })),
    ...previous
      .filter((id) => !current.includes(id))
      .map((id) => ({ type: 'remove' as const, localityId: id })),
  ]
}
