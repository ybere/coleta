/**
 * Pure composition-versioning for Catalog (decision #26).
 *
 * A locality version stores the set of its ACTIVE member producers (`memberIds`).
 * A new version is emitted ONLY when that effective (active) set changes:
 *  - create / activate / move-in of an active producer -> grows the set -> version
 *  - deactivate / move-out of an active producer -> shrinks the set -> version
 *  - create / move of an INACTIVE producer -> no active-set change -> no version
 *  - describing attributes never changes the set -> no version (service handles describe)
 *
 * No I/O: the service loads current active member sets, calls these, and persists the intents.
 */
export type VersionReason = 'genesis' | 'create-producer' | 'move-in' | 'move-out' | 'set-active'

export interface LocalityComposition {
  localityId: string
  memberIds: string[] // current active members
}

export interface VersionIntent {
  localityId: string
  memberIds: string[] // new active member set
  reason: VersionReason
}

const withMember = (ids: string[], id: string): string[] => (ids.includes(id) ? ids : [...ids, id])
const withoutMember = (ids: string[], id: string): string[] => ids.filter((x) => x !== id)

export function genesisVersion(localityId: string): VersionIntent {
  return { localityId, memberIds: [], reason: 'genesis' }
}

export function applyCreateProducer(params: {
  destination: LocalityComposition
  producerId: string
  active: boolean
}): VersionIntent[] {
  const { destination, producerId, active } = params
  if (!active) return []
  const memberIds = withMember(destination.memberIds, producerId)
  if (memberIds.length === destination.memberIds.length) return []
  return [{ localityId: destination.localityId, memberIds, reason: 'create-producer' }]
}

export function applySetProducerActive(params: {
  locality: LocalityComposition
  producerId: string
  active: boolean
  currentlyActive: boolean
}): VersionIntent[] {
  const { locality, producerId, active, currentlyActive } = params
  if (active === currentlyActive) return []
  const memberIds = active
    ? withMember(locality.memberIds, producerId)
    : withoutMember(locality.memberIds, producerId)
  return [{ localityId: locality.localityId, memberIds, reason: 'set-active' }]
}

export function applyMoveProducer(params: {
  origin: LocalityComposition
  destination: LocalityComposition
  producerId: string
  active: boolean
}): VersionIntent[] {
  const { origin, destination, producerId, active } = params
  if (!active) return []
  return [
    {
      localityId: origin.localityId,
      memberIds: withoutMember(origin.memberIds, producerId),
      reason: 'move-out',
    },
    {
      localityId: destination.localityId,
      memberIds: withMember(destination.memberIds, producerId),
      reason: 'move-in',
    },
  ]
}
