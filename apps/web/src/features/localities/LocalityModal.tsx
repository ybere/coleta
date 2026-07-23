import { SdkError } from '@coleta/sdk'
import { useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useEffect, useState } from 'react'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { useLocality } from './hooks'

export type LocalityModalProps = {
  localityId: string | null
  onClose: () => void
  onSaved?: () => void
}

export function LocalityModal({ localityId, onClose, onSaved }: LocalityModalProps) {
  const sdk = useSdk()
  const isEditing = localityId !== null
  const queryClient = useQueryClient()
  const { data: detail } = useLocality(localityId)

  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (detail) {
      setName(detail.name)
      setAddress(detail.address ?? '')
    }
  }, [detail])

  // The UI NEVER exposes raw coordinates — only whether a location is set.
  const hasCoordinates = detail?.lat !== undefined && detail?.lng !== undefined
  const linkedProducers = detail?.linked_producers ?? []

  /**
   * The shared tail of both writes: a success closes the modal over fresh queries, and a refusal
   * arrives as a thrown SdkError whose `code` is what the screen shows. A retried create is itself a
   * success on the server (same id → 200 with the existing locality), so there is no duplicate case
   * left to special-case here (ADR-0008).
   */
  async function settleWrite(write: Promise<unknown>, queryKeys: readonly unknown[][]) {
    try {
      await write
    } catch (caught) {
      setSaving(false)
      setError(caught instanceof SdkError ? (caught.code ?? null) : 'Não foi possível salvar')
      return
    }
    setSaving(false)
    for (const queryKey of queryKeys) await queryClient.invalidateQueries({ queryKey })
    onSaved?.()
    onClose()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    const trimmedAddress = address.trim()

    if (isEditing && localityId) {
      // Short-circuit when neither name nor address actually changed (no-op describe).
      const nameChanged = name !== (detail?.name ?? '')
      const addressChanged = trimmedAddress !== (detail?.address ?? '')
      if (!nameChanged && !addressChanged) {
        setSaving(false)
        onClose()
        return
      }

      return settleWrite(
        sdk.catalog.patchLocality(localityId, {
          name,
          ...(trimmedAddress ? { address: trimmedAddress } : {}),
        }),
        [['localities'], ['locality', localityId]],
      )
    }

    return settleWrite(
      sdk.catalog.createLocality({
        id: uuidv7(),
        name,
        ...(trimmedAddress ? { address: trimmedAddress } : {}),
      }),
      [['localities']],
    )
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Editar localidade' : 'Nova localidade'}
      className="fixed inset-0 flex items-center justify-center bg-foreground/40 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-md flex-col gap-4 rounded-lg bg-surface p-5"
      >
        <h2 className="font-semibold text-xl">
          {isEditing ? 'Editar localidade' : 'Nova localidade'}
        </h2>

        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">Nome</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="rounded-sm border border-border px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">Endereço</span>
          <input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            className="rounded-sm border border-border px-3 py-2"
          />
        </label>

        {hasCoordinates ? <p className="text-primary text-sm">Localização definida</p> : null}

        {linkedProducers.length > 0 ? (
          <div className="flex flex-col gap-2">
            <span className="text-muted-foreground text-sm">Produtores vinculados</span>
            <ul className="flex flex-wrap gap-2">
              {linkedProducers.map((producer) => (
                <li
                  key={producer.producer_id}
                  className="rounded-pill bg-primary-wash px-3 py-1 text-primary-ink text-sm"
                >
                  {producer.name}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-border px-4 py-2"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-sm bg-primary px-4 py-2 font-medium text-surface disabled:opacity-60"
          >
            Salvar
          </button>
        </div>
      </form>
    </div>
  )
}
