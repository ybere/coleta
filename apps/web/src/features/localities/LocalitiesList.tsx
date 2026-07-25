import { useLocalities } from './hooks'
import { LocalityModal } from './LocalityModal'
import { useLocalitiesUi } from './store'

export function LocalitiesList() {
  const { data, isLoading } = useLocalities()
  const { creating, editingId, openCreate, openEdit, close } = useLocalitiesUi()
  const modalOpen = creating || editingId !== null

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="font-semibold text-2xl">Localidades</h1>
        <button
          type="button"
          onClick={openCreate}
          className="rounded-sm bg-primary px-4 py-2 font-medium text-surface"
        >
          Nova localidade
        </button>
      </header>

      {isLoading ? (
        <p className="text-muted-foreground">Carregando...</p>
      ) : data && data.items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {data.items.map((locality) => (
            <li key={locality.locality_id}>
              <button
                type="button"
                onClick={() => openEdit(locality.locality_id)}
                className="flex w-full items-center justify-between rounded-sm border border-border bg-surface px-4 py-3 text-left"
              >
                <span className="font-medium text-foreground">{locality.name}</span>
                <span className="text-muted-foreground text-sm">
                  {locality.producers_count ?? 0} produtores
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Nenhuma localidade encontrada</p>
      )}

      {modalOpen ? <LocalityModal localityId={editingId} onClose={close} /> : null}
    </section>
  )
}
