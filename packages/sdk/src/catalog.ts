import {
  type CreateLocality,
  type CreateProducer,
  commandResult,
  createLocality,
  createProducer,
  type DescribeLocality,
  type DescribeProducer,
  describeLocality,
  describeProducer,
  type LocalityDetail,
  localitiesResult,
  localityDetail,
  localityQuery,
  type MoveProducer,
  moveProducer,
  type ProducerDetail,
  type ProducersResult,
  producerDetail,
  producerQuery,
  producersResult,
  type SetLocalityActive,
  type SetProducerActive,
  setLocalityActive,
  setProducerActive,
} from '@coleta/contracts'
import type { Http } from './http'

// LocalitiesResult is not exported from @coleta/contracts — derive it locally
type LocalitiesResult = (typeof localitiesResult)['_output']

// Client-side list query types: accept native booleans instead of server-side 'true'|'false' strings.
// The toQueryString helper converts them via String(v), yielding the correct URL representation.
type ProducerListParams = {
  search?: string
  locality_id?: string
  active?: boolean
  unlinked?: boolean
  cursor?: string
  limit?: number
}

type LocalityListParams = {
  include_count?: boolean
  cursor?: string
  limit?: number
}

export function createCatalogClient(http: Http) {
  return {
    // commands — validate input with the schema BEFORE sending; async so validation errors
    // become rejected Promises (not synchronous throws) for consistent error handling
    createProducer: async (input: CreateProducer) =>
      http.post('/v1/catalog/create-producer', createProducer.parse(input), commandResult),
    describeProducer: async (input: DescribeProducer) =>
      http.post('/v1/catalog/describe-producer', describeProducer.parse(input), commandResult),
    moveProducer: async (input: MoveProducer) =>
      http.post('/v1/catalog/move-producer', moveProducer.parse(input), commandResult),
    setProducerActive: async (input: SetProducerActive) =>
      http.post('/v1/catalog/set-producer-active', setProducerActive.parse(input), commandResult),
    createLocality: async (input: CreateLocality) =>
      http.post('/v1/catalog/create-locality', createLocality.parse(input), commandResult),
    describeLocality: async (input: DescribeLocality) =>
      http.post('/v1/catalog/describe-locality', describeLocality.parse(input), commandResult),
    setLocalityActive: async (input: SetLocalityActive) =>
      http.post('/v1/catalog/set-locality-active', setLocalityActive.parse(input), commandResult),
    // queries — pass params as-is; server validates; booleans stringify correctly in the URL
    producers: (query: ProducerListParams = {}): Promise<ProducersResult> =>
      http.get('/v1/catalog/producers', query as Record<string, unknown>, producersResult),
    // async so a synchronous Zod `.parse()` throw on an invalid uuid becomes a rejected Promise,
    // consistent with the command methods above.
    producer: async (query: { producer_id: string }): Promise<ProducerDetail> =>
      http.get('/v1/catalog/producer', producerQuery.parse(query), producerDetail),
    localities: (query: LocalityListParams = {}): Promise<LocalitiesResult> =>
      http.get('/v1/catalog/localities', query as Record<string, unknown>, localitiesResult),
    locality: async (query: { locality_id: string }): Promise<LocalityDetail> =>
      http.get('/v1/catalog/locality', localityQuery.parse(query), localityDetail),
  }
}
export type CatalogClient = ReturnType<typeof createCatalogClient>
