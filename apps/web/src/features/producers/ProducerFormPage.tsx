import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { useLocalities } from '../localities/hooks'
import type { ProducerFormValues } from './diff'
import { useProducer } from './hooks'
import { ProducerForm } from './ProducerForm'

export function ProducerFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: localitiesData } = useLocalities()
  const { data: producerDetail, isLoading } = useProducer(id)

  const localities = (localitiesData?.items ?? []).map((l) => ({
    id: l.locality_id,
    name: l.name,
  }))

  function handleSaved() {
    queryClient.invalidateQueries({ queryKey: ['producers'] })
    navigate('/producers')
  }

  if (id && isLoading) {
    return <p className="text-muted-foreground">Carregando...</p>
  }

  const original: ProducerFormValues | null = producerDetail
    ? {
        id: producerDetail.producer_id,
        name: producerDetail.name,
        locality_id: producerDetail.locality_id,
        active: producerDetail.active,
        ...(producerDetail.phone !== undefined ? { phone: producerDetail.phone } : {}),
      }
    : null

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-semibold text-2xl">{original ? 'Editar produtor' : 'Novo produtor'}</h1>
      <ProducerForm producer={original} localities={localities} onSaved={handleSaved} />
    </section>
  )
}
