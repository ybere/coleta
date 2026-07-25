import type { ProfileResult } from '@coleta/contracts'
import { SdkError } from '@coleta/sdk'
import { ActivityIndicator, View } from 'react-native'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { useProfilePhoto } from '@/features/profile/hooks'

/** Turns an upload/delete failure into a message in the app's language, switching on the stable code. */
function messageFor(error: unknown): string {
  if (error instanceof SdkError) {
    if (error.code === 'unsupported media type') return 'Formato não suportado. Use JPEG ou PNG.'
    if (error.code === 'media too large') return 'A imagem é grande demais (máx. 5 MB).'
  }
  return 'Não foi possível concluir. Tente novamente.'
}

/**
 * The lines under the avatar: the lane still running, the last lane having failed, and whatever the
 * current mutation threw. They are independent — an upload can fail right after a previous one did.
 */
function PhotoNotices({
  photoStatus,
  error,
}: {
  photoStatus: ProfileResult['photo_status']
  error: unknown
}) {
  return (
    <>
      {photoStatus === 'uploading' ? (
        <Text className="text-muted-foreground text-sm">Processando o envio…</Text>
      ) : null}
      {photoStatus === 'failed' ? (
        <Text className="text-destructive text-sm">O último envio falhou. Tente de novo.</Text>
      ) : null}
      {error ? <Text className="text-destructive text-sm">{messageFor(error)}</Text> : null}
    </>
  )
}

/**
 * Send/replace, plus the remove that only exists once there is a photo to remove. Rendered as bare
 * siblings: the screen's own `View` already spaces them, so there is no wrapper here.
 */
function PhotoActions({
  hasPhoto,
  uploading,
  busy,
  onPick,
  onRemove,
}: {
  hasPhoto: boolean
  uploading: boolean
  busy: boolean
  onPick: () => void
  onRemove: () => void
}) {
  return (
    <>
      <Button onPress={onPick} disabled={busy}>
        <Text>{uploading ? 'Enviando…' : hasPhoto ? 'Trocar foto' : 'Enviar foto'}</Text>
      </Button>
      {hasPhoto ? (
        <Button variant="outline" onPress={onRemove} disabled={busy}>
          <Text>Remover</Text>
        </Button>
      ) : null}
    </>
  )
}

/** The avatar, falling back to the initials until a photo has actually landed. */
function ProfileAvatar({ photoUrl, initials }: { photoUrl: string | null; initials: string }) {
  return (
    <Avatar className="h-24 w-24">
      {photoUrl ? (
        <AvatarImage source={{ uri: photoUrl }} />
      ) : (
        <AvatarFallback className="text-xl">{initials}</AvatarFallback>
      )}
    </Avatar>
  )
}

export default function ProfileScreen() {
  const { profile, isPending, uploading, busy, error, pick, remove } = useProfilePhoto()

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

      <ProfileAvatar photoUrl={profile.photo_url} initials={profile.initials} />

      <PhotoNotices photoStatus={profile.photo_status} error={error} />

      <PhotoActions
        hasPhoto={Boolean(profile.photo_url)}
        uploading={uploading}
        busy={busy}
        onPick={pick}
        onRemove={remove}
      />
    </View>
  )
}
