import { type FormEvent, useState } from 'react'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { type ProducerFormValues, planProducerWrites, runProducerPlan } from './diff'

export type LocalityOption = { id: string; name: string }

export type ProducerFormProps = {
  producer: ProducerFormValues | null
  localities: LocalityOption[]
  onSaved?: () => void
}

function initialValues(
  producer: ProducerFormValues | null,
  localities: LocalityOption[],
): ProducerFormValues {
  if (producer) return { ...producer }
  return { id: uuidv7(), name: '', locality_id: localities[0]?.id ?? '', active: true }
}

export function ProducerForm({ producer, localities, onSaved }: ProducerFormProps) {
  const sdk = useSdk()
  const [values, setValues] = useState<ProducerFormValues>(() =>
    initialValues(producer, localities),
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    const plan = planProducerWrites(producer, values)
    const outcome = await runProducerPlan(sdk.catalog, values.id, plan)
    setSaving(false)
    if (outcome.ok) {
      onSaved?.()
      return
    }
    // The problem code is the stable machine-readable half; it doubles as the fallback message.
    setError(outcome.code ?? 'Não foi possível salvar')
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground text-sm">Nome</span>
        <input
          value={values.name}
          onChange={(event) => setValues((prev) => ({ ...prev, name: event.target.value }))}
          className="rounded-sm border border-border px-3 py-2"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground text-sm">Telefone</span>
        <input
          value={values.phone ?? ''}
          onChange={(event) =>
            setValues((prev) => ({ ...prev, phone: event.target.value || undefined }))
          }
          className="rounded-sm border border-border px-3 py-2"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground text-sm">Localidade</span>
        <select
          value={values.locality_id}
          onChange={(event) => setValues((prev) => ({ ...prev, locality_id: event.target.value }))}
          className="rounded-sm border border-border px-3 py-2"
        >
          {localities.map((locality) => (
            <option key={locality.id} value={locality.id}>
              {locality.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-foreground text-sm">
        <input
          type="checkbox"
          checked={values.active}
          onChange={(event) => setValues((prev) => ({ ...prev, active: event.target.checked }))}
        />
        Ativo
      </label>

      {error ? (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={saving}
        className="rounded-sm bg-primary px-4 py-2 font-medium text-surface disabled:opacity-60"
      >
        Salvar
      </button>
    </form>
  )
}
