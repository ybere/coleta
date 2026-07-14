import {
  type CommandResult,
  type CreateLocality,
  type CreateProducer,
  commandResult,
  createLocality,
  createProducer,
  type DescribeLocality,
  type DescribeProducer,
  describeLocality,
  describeProducer,
  type LocalitiesClientQuery,
  type LocalitiesResult,
  type LocalityDetail,
  localitiesClientQuery,
  localitiesResult,
  localityDetail,
  localityQuery,
  type MoveProducer,
  moveProducer,
  type ProducerDetail,
  type ProducersClientQuery,
  type ProducersResult,
  producerDetail,
  producerQuery,
  producersClientQuery,
  producersResult,
  type SetLocalityActive,
  type SetProducerActive,
  setLocalityActive,
  setProducerActive,
} from '@coleta/contracts'
import type { Http } from './http'

export function createCatalogClient(http: Http) {
  return {
    // commands — validate input with the schema BEFORE sending; async so validation errors
    // become rejected Promises (not synchronous throws) for consistent error handling
    createProducer: async (input: CreateProducer): Promise<CommandResult> =>
      http.post('/v1/catalog/create-producer', createProducer.parse(input), commandResult),
    describeProducer: async (input: DescribeProducer): Promise<CommandResult> =>
      http.post('/v1/catalog/describe-producer', describeProducer.parse(input), commandResult),
    moveProducer: async (input: MoveProducer): Promise<CommandResult> =>
      http.post('/v1/catalog/move-producer', moveProducer.parse(input), commandResult),
    setProducerActive: async (input: SetProducerActive): Promise<CommandResult> =>
      http.post('/v1/catalog/set-producer-active', setProducerActive.parse(input), commandResult),
    createLocality: async (input: CreateLocality): Promise<CommandResult> =>
      http.post('/v1/catalog/create-locality', createLocality.parse(input), commandResult),
    describeLocality: async (input: DescribeLocality): Promise<CommandResult> =>
      http.post('/v1/catalog/describe-locality', describeLocality.parse(input), commandResult),
    setLocalityActive: async (input: SetLocalityActive): Promise<CommandResult> =>
      http.post('/v1/catalog/set-locality-active', setLocalityActive.parse(input), commandResult),
    // queries — async + validate input with the client-input schema (native booleans) BEFORE sending,
    // so a bad uuid/limit is a rejected Promise locally; the http layer stringifies booleans for the URL.
    producers: async (query: ProducersClientQuery = {}): Promise<ProducersResult> =>
      http.get('/v1/catalog/producers', producersClientQuery.parse(query), producersResult),
    producer: async (query: { producer_id: string }): Promise<ProducerDetail> =>
      http.get('/v1/catalog/producer', producerQuery.parse(query), producerDetail),
    localities: async (query: LocalitiesClientQuery = {}): Promise<LocalitiesResult> =>
      http.get('/v1/catalog/localities', localitiesClientQuery.parse(query), localitiesResult),
    locality: async (query: { locality_id: string }): Promise<LocalityDetail> =>
      http.get('/v1/catalog/locality', localityQuery.parse(query), localityDetail),
  }
}
export type CatalogClient = ReturnType<typeof createCatalogClient>
