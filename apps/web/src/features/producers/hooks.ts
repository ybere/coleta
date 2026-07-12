import type { ProducerDetail, ProducersResult } from '@coleta/contracts'
import { useQuery } from '@tanstack/react-query'
import { useSdk } from '../../providers/app'

export type ProducerFilters = {
  search?: string
  active?: boolean
  locality_id?: string
}

/** List producers for the catalog admin screen. The query key stays stable per filter set. */
export function useProducers(filters: ProducerFilters = {}) {
  const sdk = useSdk()
  return useQuery<ProducersResult>({
    queryKey: ['producers', filters],
    queryFn: () => sdk.catalog.producers(filters),
  })
}

/** Fetch a single producer detail for the edit form. Disabled when `id` is undefined. */
export function useProducer(id: string | undefined) {
  const sdk = useSdk()
  return useQuery<ProducerDetail>({
    queryKey: ['producer', id],
    queryFn: () => sdk.catalog.producer({ producer_id: id as string }),
    enabled: Boolean(id),
  })
}
