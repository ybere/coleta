import type { RouteChangelogItem } from '@coleta/contracts'
import { Link, useParams } from 'react-router-dom'
import { TEST_LABEL, useRouteChangelog, useRouteModel, WEEKDAY_LABEL } from './hooks'

/** Assemble the human sentence in the client — copy/i18n stays out of the API's structured items. */
function changelogSentence(item: RouteChangelogItem): string {
  switch (item.type) {
    case 'add':
      return `${item.locality_name} foi adicionada à rota`
    case 'remove':
      return `${item.locality_name} foi removida da rota`
    case 'init':
      return 'Rota criada'
  }
}

/** Read-only view of a route's composition (tela 29 model cards) plus its human-readable changelog. */
export function RouteDetail() {
  const { id = '' } = useParams<{ id: string }>()
  const { data: model, isLoading, isError } = useRouteModel(id)
  const { data: changelog } = useRouteChangelog(id)

  /* A failed read must not be an eternal "Carregando...": the operator is left with no signal and
     nothing to retry, on the screen that says which localities a run should have covered. */
  if (isError) return <p className="text-destructive">Não foi possível carregar a rota.</p>
  if (isLoading || !model) {
    return <p className="text-muted-foreground">Carregando...</p>
  }

  const enabledTests = model.quality.tests.filter((test) => test.enabled)

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">{WEEKDAY_LABEL[model.weekday]}</span>
          <h1 className="font-semibold text-2xl">{model.name}</h1>
          <span className="text-muted-foreground text-sm">{model.driver.name}</span>
          {model.substitute_driver ? (
            <span className="text-muted-foreground text-sm">
              Substituto: {model.substitute_driver.name}
            </span>
          ) : null}
        </div>
        <Link
          to={`/routes/${id}/edit`}
          className="rounded-sm bg-primary px-4 py-2 font-medium text-surface"
        >
          Editar rota
        </Link>
      </header>

      <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-4">
        <h2 className="font-medium text-foreground">Localidades</h2>
        <ul className="flex flex-col gap-2">
          {model.localities.map((locality) => (
            <li key={locality.id} className="flex items-center justify-between">
              <span className="text-foreground">{locality.name}</span>
              <span className="text-muted-foreground text-sm">
                {locality.producers_count} produtores
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-4">
        <h2 className="font-medium text-foreground">Exame de qualidade</h2>
        {model.quality.active ? (
          <div className="flex items-center gap-3">
            <span className="rounded-pill bg-primary-wash px-3 py-1 text-primary-ink text-sm">
              Qualidade ativa
            </span>
            <span className="text-muted-foreground text-sm">
              {enabledTests.map((test) => TEST_LABEL[test.type]).join(' · ')}
            </span>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">Exame desativado nesta rota</p>
        )}
      </div>

      <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-4">
        <h2 className="font-medium text-foreground">O que mudou nesta rota</h2>
        {changelog && changelog.items.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {changelog.items.map((item) => (
              <li
                key={`${item.type}-${item.date}-${item.locality_name ?? ''}`}
                className="flex flex-col"
              >
                <span className="text-foreground">{changelogSentence(item)}</span>
                <span className="text-muted-foreground text-sm">
                  {new Date(item.date).toLocaleDateString('pt-BR')}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">Sem alterações registradas</p>
        )}
      </div>
    </section>
  )
}
