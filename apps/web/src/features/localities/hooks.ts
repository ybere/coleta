import { useQuery } from '@tanstack/react-query'
import { sdk } from '../../lib/sdk'

/** List localities with their producer counts for the catalog admin screen. */
export function useLocalities() {
  return useQuery({
    queryKey: ['localities'],
    queryFn: () => sdk.catalog.localities({ include_count: true }),
  })
}

/** Fetch a single locality detail (including linked producers). Disabled when `id` is empty. */
export function useLocality(id: string | null) {
  return useQuery({
    queryKey: ['locality', id],
    queryFn: () => sdk.catalog.locality({ locality_id: id as string }),
    enabled: Boolean(id),
  })
}
