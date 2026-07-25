import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSdk } from '../../providers/app'

const KEY = ['profile'] as const

/** The signed-in user, including the freshly presigned `photo_url` and `photo_status`. */
export function useProfile() {
  const sdk = useSdk()
  return useQuery({ queryKey: KEY, queryFn: () => sdk.auth.me() })
}

/**
 * Uploads a picked image through the whole lane (open → PUT to storage → complete) in one SDK call, then
 * refetches the profile so the new `photo_url` shows immediately.
 */
export function useUploadPhoto() {
  const sdk = useSdk()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => sdk.auth.uploadPhoto(file, file.type),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export function useDeletePhoto() {
  const sdk = useSdk()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => sdk.auth.deletePhoto(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}
