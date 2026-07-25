import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as ImagePicker from 'expo-image-picker'
import { useSdk } from '../../providers/app'

const KEY = ['profile'] as const

/**
 * Asks for library permission and opens the system picker. Returns the chosen asset, or `undefined`
 * for BOTH "nothing happened" outcomes — permission denied and the user backing out — because the
 * screen treats them the same way: no upload, no message. Kept out of the component so the decision
 * can be exercised without rendering anything.
 */
export async function pickImage(): Promise<ImagePicker.ImagePickerAsset | undefined> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
  if (!permission.granted) return undefined
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })
  return result.canceled ? undefined : result.assets[0]
}

/**
 * Everything the profile screen needs about the avatar, as ONE facade rather than the web's three
 * separate hooks: on native the pick step belongs to the same gesture as the upload, so splitting them
 * would only push the wiring back into the component. The screen is left with no derived state of its
 * own — it renders `profile` and calls `pick`/`remove`.
 *
 * The bytes are read from the picked asset's local URI and handed to the same SDK lane the web uses
 * (open -> PUT to storage -> complete); the API never sees them. A settled mutation refetches the
 * profile so the new `photo_url` shows immediately.
 */
export function useProfilePhoto() {
  const sdk = useSdk()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: KEY, queryFn: () => sdk.auth.me() })
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: KEY })

  const upload = useMutation({
    mutationFn: async (asset: ImagePicker.ImagePickerAsset) => {
      const blob = await (await fetch(asset.uri)).blob()
      return sdk.auth.uploadPhoto(blob, asset.mimeType ?? 'image/jpeg')
    },
    onSuccess,
  })
  const remove = useMutation({ mutationFn: () => sdk.auth.deletePhoto(), onSuccess })

  return {
    profile: query.data,
    isPending: query.isPending,
    uploading: upload.isPending,
    busy: upload.isPending || remove.isPending,
    error: upload.error ?? remove.error,
    pick: async () => {
      const asset = await pickImage()
      if (asset) upload.mutate(asset)
    },
    remove: () => remove.mutate(),
  }
}
