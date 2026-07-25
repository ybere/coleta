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

export function ProfilePage() {
  const { data: profile, isPending } = useProfile()
  const upload = useUploadPhoto()
  const remove = useDeletePhoto()
  const fileInput = useRef<HTMLInputElement>(null)

  const busy = upload.isPending || remove.isPending
  const error = upload.error ?? remove.error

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

        {profile.photo_status === 'uploading' ? (
          <p className="text-muted-foreground text-sm">Processando o envio…</p>
        ) : null}
        {profile.photo_status === 'failed' ? (
          <p className="text-destructive text-sm">O último envio falhou. Tente de novo.</p>
        ) : null}
        {error ? <p className="text-destructive text-sm">{messageFor(error)}</p> : null}

        {/* Hidden input driven by the button — the browser file picker with an image-only filter. */}
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png"
          className="hidden"
          onChange={onPick}
        />

        <div className="flex gap-2">
          <Button type="button" onClick={() => fileInput.current?.click()} disabled={busy}>
            {upload.isPending ? 'Enviando…' : profile.photo_url ? 'Trocar foto' : 'Enviar foto'}
          </Button>
          {profile.photo_url ? (
            <Button type="button" variant="outline" onClick={() => remove.mutate()} disabled={busy}>
              Remover
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
