import type { ProfileResult } from '@coleta/contracts'
import { SdkError } from '@coleta/sdk'
import { useRef } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useDeletePhoto, useProfile, useUploadPhoto } from './hooks'

/** Turns an upload/delete failure into a message in the app's language, switching on the stable code. */
function messageFor(error: unknown): string {
  if (error instanceof SdkError) {
    switch (error.code) {
      case 'unsupported media type':
        return 'Formato não suportado. Envie um JPEG ou PNG.'
      case 'media too large':
        return 'A imagem é grande demais (máx. 5 MB).'
      default:
        return 'Não foi possível concluir. Tente novamente.'
    }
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
        <p className="text-muted-foreground text-sm">Processando o envio…</p>
      ) : null}
      {photoStatus === 'failed' ? (
        <p className="text-destructive text-sm">O último envio falhou. Tente de novo.</p>
      ) : null}
      {error ? <p className="text-destructive text-sm">{messageFor(error)}</p> : null}
    </>
  )
}

/**
 * Send/replace, plus the remove that only exists once there is a photo to remove. They share one flex
 * row of their own, so the card's column layout does not stack them.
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
    <div className="flex gap-2">
      <Button type="button" onClick={onPick} disabled={busy}>
        {uploading ? 'Enviando…' : hasPhoto ? 'Trocar foto' : 'Enviar foto'}
      </Button>
      {hasPhoto ? (
        <Button type="button" variant="outline" onClick={onRemove} disabled={busy}>
          Remover
        </Button>
      ) : null}
    </div>
  )
}

export function ProfilePage() {
  const { data: profile, isPending } = useProfile()
  const upload = useUploadPhoto()
  const remove = useDeletePhoto()
  const fileInput = useRef<HTMLInputElement>(null)

  const onPick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Reset the value so re-picking the SAME file fires change again.
    event.target.value = ''
    if (file) upload.mutate(file)
  }

  if (isPending || !profile) {
    return <p className="text-muted-foreground">Carregando…</p>
  }

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle>Perfil</CardTitle>
        <CardDescription>Sua foto aparece para a equipe.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4">
        <Avatar className="h-24 w-24">
          {profile.photo_url ? <AvatarImage src={profile.photo_url} alt={profile.name} /> : null}
          <AvatarFallback className="text-xl">{profile.initials}</AvatarFallback>
        </Avatar>

        <PhotoNotices photoStatus={profile.photo_status} error={upload.error ?? remove.error} />

        {/* Hidden input driven by the button — the browser file picker with an image-only filter. */}
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png"
          className="hidden"
          onChange={onPick}
        />

        <PhotoActions
          hasPhoto={Boolean(profile.photo_url)}
          uploading={upload.isPending}
          busy={upload.isPending || remove.isPending}
          onPick={() => fileInput.current?.click()}
          onRemove={() => remove.mutate()}
        />
      </CardContent>
    </Card>
  )
}
