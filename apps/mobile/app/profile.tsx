import { SdkError } from '@coleta/sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as ImagePicker from 'expo-image-picker'
import { ActivityIndicator, View } from 'react-native'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { useSdk } from '../providers/app'

const KEY = ['profile'] as const

/** Turns an upload/delete failure into a message in the app's language, switching on the stable code. */
function messageFor(error: unknown): string {
  if (error instanceof SdkError) {
    if (error.code === 'unsupported media type') return 'Formato não suportado. Use JPEG ou PNG.'
    if (error.code === 'media too large') return 'A imagem é grande demais (máx. 5 MB).'
  }
  return 'Não foi possível concluir. Tente novamente.'
}

export default function ProfileScreen() {
  const sdk = useSdk()
  const queryClient = useQueryClient()
  const { data: profile, isPending } = useQuery({ queryKey: KEY, queryFn: () => sdk.auth.me() })

  const invalidate = () => queryClient.invalidateQueries({ queryKey: KEY })

  const upload = useMutation({
    mutationFn: async (asset: ImagePicker.ImagePickerAsset) => {
      // Read the picked file's bytes, then hand them to the same SDK flow the web uses (open → PUT →
      // complete). The API never sees the bytes; they go straight to storage via the presigned PUT.
      const blob = await (await fetch(asset.uri)).blob()
      return sdk.auth.uploadPhoto(blob, asset.mimeType ?? 'image/jpeg')
    },
    onSuccess: invalidate,
  })
  const remove = useMutation({ mutationFn: () => sdk.auth.deletePhoto(), onSuccess: invalidate })

  const busy = upload.isPending || remove.isPending
  const error = upload.error ?? remove.error

  const pick = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) return
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })
    if (!result.canceled && result.assets[0]) upload.mutate(result.assets[0])
  }

  if (isPending || !profile) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color="#0d6f45" />
      </View>
    )
  }

  return (
    <View className="flex-1 items-center gap-4 bg-background p-6">
      <Text className="font-semibold text-foreground text-xl">Perfil</Text>

      <Avatar className="h-24 w-24">
        {profile.photo_url ? (
          <AvatarImage source={{ uri: profile.photo_url }} />
        ) : (
          <AvatarFallback className="text-xl">{profile.initials}</AvatarFallback>
        )}
      </Avatar>

      {profile.photo_status === 'uploading' ? (
        <Text className="text-muted-foreground text-sm">Processando o envio…</Text>
      ) : null}
      {profile.photo_status === 'failed' ? (
        <Text className="text-destructive text-sm">O último envio falhou. Tente de novo.</Text>
      ) : null}
      {error ? <Text className="text-destructive text-sm">{messageFor(error)}</Text> : null}

      <Button onPress={pick} disabled={busy}>
        <Text>
          {upload.isPending ? 'Enviando…' : profile.photo_url ? 'Trocar foto' : 'Enviar foto'}
        </Text>
      </Button>
      {profile.photo_url ? (
        <Button variant="outline" onPress={() => remove.mutate()} disabled={busy}>
          <Text>Remover</Text>
        </Button>
      ) : null}
    </View>
  )
}
