import {
  type CreateLocality,
  type CreateProducer,
  createLocality,
  createProducer,
  type LocalitiesClientQuery,
  type LocalitiesResult,
  type LocalityDetail,
  localitiesClientQuery,
  localitiesResult,
  localityDetail,
  type PatchLocality,
  type PatchProducer,
  type ProducerDetail,
  type ProducersClientQuery,
  type ProducersResult,
  patchLocality,
  patchProducer,
  producerDetail,
  producersClientQuery,
  producersResult,
  type SetActive,
  type SetProducerLocality,
  setActive,
  setProducerLocality,
} from '@coleta/contracts'
import type { Http } from './http'

/**
 * Every write answers with the resource itself, so a caller never needs a follow-up read — and a
 * domain refusal arrives as a thrown SdkError carrying `problem.code`, not as a status field the
 * caller could forget to inspect (ADR-0008).
 */
export function createCatalogClient(http: Http) {
  return {
    // Inputs are validated against the contract BEFORE the request goes out, so a bad uuid is a
    // rejected Promise locally rather than a round trip.
    createProducer: async (input: CreateProducer): Promise<ProducerDetail> =>
      http.post('/v1/catalog/producers', createProducer.parse(input), producerDetail),
    patchProducer: async (id: string, input: PatchProducer): Promise<ProducerDetail> =>
      http.patch(`/v1/catalog/producers/${id}`, patchProducer.parse(input), producerDetail),
    setProducerLocality: async (id: string, input: SetProducerLocality): Promise<ProducerDetail> =>
      http.put(
        `/v1/catalog/producers/${id}/locality`,
        setProducerLocality.parse(input),
        producerDetail,
      ),
    setProducerActive: async (id: string, input: SetActive): Promise<ProducerDetail> =>
      http.put(`/v1/catalog/producers/${id}/active`, setActive.parse(input), producerDetail),

    createLocality: async (input: CreateLocality): Promise<LocalityDetail> =>
      http.post('/v1/catalog/localities', createLocality.parse(input), localityDetail),
    patchLocality: async (id: string, input: PatchLocality): Promise<LocalityDetail> =>
      http.patch(`/v1/catalog/localities/${id}`, patchLocality.parse(input), localityDetail),
    setLocalityActive: async (id: string, input: SetActive): Promise<LocalityDetail> =>
      http.put(`/v1/catalog/localities/${id}/active`, setActive.parse(input), localityDetail),

    // Queries — the client-input schemas hold native booleans; the http layer stringifies them for the URL.
    producers: async (query: ProducersClientQuery = {}): Promise<ProducersResult> =>
      http.get('/v1/catalog/producers', producersClientQuery.parse(query), producersResult),
    producer: async (id: string): Promise<ProducerDetail> =>
      http.get(`/v1/catalog/producers/${id}`, undefined, producerDetail),
    localities: async (query: LocalitiesClientQuery = {}): Promise<LocalitiesResult> =>
      http.get('/v1/catalog/localities', localitiesClientQuery.parse(query), localitiesResult),
    locality: async (id: string): Promise<LocalityDetail> =>
      http.get(`/v1/catalog/localities/${id}`, undefined, localityDetail),
  }
}
export type CatalogClient = ReturnType<typeof createCatalogClient>
