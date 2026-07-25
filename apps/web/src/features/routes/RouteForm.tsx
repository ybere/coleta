import type { QualityEvidence, QualityTest, QualityTestType } from '@coleta/contracts'
import { type FormEvent, useState } from 'react'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { planRouteWrites, type RouteFormValues, runRoutePlan } from './diff'
import { TEST_LABEL, WEEKDAY_LABEL } from './hooks'

export type DriverOption = { id: string; name: string }
export type LocalityOption = { id: string; name: string; producers_count: number }

export type RouteFormProps = {
  route: RouteFormValues | null
  drivers: DriverOption[]
  localities: LocalityOption[]
  onSaved?: () => void
}

const EVIDENCE_OPTIONS: { value: QualityEvidence; label: string }[] = [
  { value: 'none', label: 'Não pedir' },
  { value: 'photo', label: 'Foto' },
  { value: 'video', label: 'Vídeo' },
]

/** The three test types, all disabled, evidence `none` — the shape a brand-new route starts from. */
const DEFAULT_TESTS: QualityTest[] = [
  { type: 'temperature', enabled: false, evidence: 'none' },
  { type: 'alizarol', enabled: false, evidence: 'none' },
  { type: 'ph', enabled: false, evidence: 'none' },
]

function initialValues(route: RouteFormValues | null, drivers: DriverOption[]): RouteFormValues {
  if (route) return { ...route }
  return {
    id: uuidv7(),
    name: '',
    weekday: 'monday',
    driver_id: drivers[0]?.id ?? '',
    substitute_driver_id: null,
    locality_ids: [],
    tests: DEFAULT_TESTS,
  }
}

export function RouteForm({ route, drivers, localities, onSaved }: RouteFormProps) {
  const sdk = useSdk()
  const [values, setValues] = useState<RouteFormValues>(() => initialValues(route, drivers))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function toggleLocality(id: string, checked: boolean) {
    setValues((prev) => ({
      ...prev,
      locality_ids: checked
        ? [...prev.locality_ids, id]
        : prev.locality_ids.filter((value) => value !== id),
    }))
  }

  function updateTest(type: QualityTestType, patch: Partial<QualityTest>) {
    setValues((prev) => ({
      ...prev,
      tests: prev.tests.map((test) => (test.type === type ? { ...test, ...patch } : test)),
    }))
  }

  const enabledTests = values.tests.filter((test) => test.enabled)
  const enabledCount = enabledTests.length
  const enabledLabels = enabledTests.map((test) => TEST_LABEL[test.type])
  const qualitySummary =
    enabledCount > 0
      ? `Formulário de qualidade ativo · ${enabledCount} ${enabledCount === 1 ? 'teste' : 'testes'} (${enabledLabels.join(' · ')})`
      : 'Exame desativado nesta rota'

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    const plan = planRouteWrites(route, values)
    if (plan.length === 0) {
      setSaving(false)
      onSaved?.()
      return
    }
    const outcome = await runRoutePlan(sdk.routes, values.id, plan)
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
        <span className="text-muted-foreground text-sm">Dia da semana</span>
        <select
          value={values.weekday}
          onChange={(event) =>
            setValues((prev) => ({
              ...prev,
              weekday: event.target.value as RouteFormValues['weekday'],
            }))
          }
          className="rounded-sm border border-border px-3 py-2"
        >
          {Object.entries(WEEKDAY_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground text-sm">Motorista responsável</span>
        <select
          value={values.driver_id}
          onChange={(event) => setValues((prev) => ({ ...prev, driver_id: event.target.value }))}
          className="rounded-sm border border-border px-3 py-2"
        >
          {drivers.map((driver) => (
            <option key={driver.id} value={driver.id}>
              {driver.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground text-sm">Motorista substituto</span>
        <select
          value={values.substitute_driver_id ?? ''}
          onChange={(event) =>
            setValues((prev) => ({ ...prev, substitute_driver_id: event.target.value || null }))
          }
          className="rounded-sm border border-border px-3 py-2"
        >
          <option value="">Sem substituto</option>
          {drivers.map((driver) => (
            <option key={driver.id} value={driver.id}>
              {driver.name}
            </option>
          ))}
        </select>
      </label>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium text-foreground">Localidades nesta rota</h2>
        {localities.map((locality) => (
          <label
            key={locality.id}
            className="flex items-center justify-between rounded-sm border border-border bg-surface px-4 py-3"
          >
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={values.locality_ids.includes(locality.id)}
                onChange={(event) => toggleLocality(locality.id, event.target.checked)}
              />{' '}
              {locality.name}
            </span>
            <span className="text-muted-foreground text-sm">
              {locality.producers_count} produtores
            </span>
          </label>
        ))}
        <p className="text-muted-foreground text-sm">
          As mudanças de localidades valem a partir de agora; coletas já feitas continuam como
          estavam.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium text-foreground">Exame de qualidade</h2>
        <p className="text-muted-foreground text-sm">
          Sem nenhum teste ligado, o exame fica desativado.
        </p>
        {values.tests.map((test) => (
          <div
            key={test.type}
            className="flex flex-col gap-2 rounded-sm border border-border bg-surface px-4 py-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-foreground">{TEST_LABEL[test.type]}</span>
              <button
                type="button"
                role="switch"
                aria-checked={test.enabled}
                aria-label={TEST_LABEL[test.type]}
                onClick={() => updateTest(test.type, { enabled: !test.enabled })}
                className="rounded-sm border border-border px-3 py-1 text-sm"
              >
                {test.enabled ? 'Ligado' : 'Desligado'}
              </button>
            </div>
            {test.enabled ? (
              <div role="radiogroup" aria-label="Evidência" className="flex gap-2">
                {EVIDENCE_OPTIONS.map((option) => (
                  <label key={option.value} className="flex items-center gap-1 text-sm">
                    <input
                      type="radio"
                      name={`evidence-${test.type}`}
                      value={option.value}
                      checked={test.evidence === option.value}
                      onChange={() => updateTest(test.type, { evidence: option.value })}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        ))}
        <p className="text-muted-foreground text-sm">{qualitySummary}</p>
      </section>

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
        Salvar rota
      </button>
    </form>
  )
}
