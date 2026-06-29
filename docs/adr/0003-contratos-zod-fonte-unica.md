# Contratos Zod como fonte única (API + SDK + outbox offline)

Os comandos/consultas (`<domain>/<action>`) e o envelope de sync são definidos **uma vez**
como **schemas Zod** em `@coleta/contracts`. A API (Fastify) valida e infere tipos a partir
deles via `fastify-type-provider-zod`; o `@coleta/sdk` deriva o cliente tipado; e o **mobile**
usa os mesmos schemas para **validar comandos na outbox antes de enfileirar**. Uma fonte,
três consumidores — sem tipos duplicados que divergem.

## Considerações

- **Zod** sobre TypeBox: ergonomia e familiaridade pesaram mais que a validação ajv nativa
  do Fastify; e o cliente RN/web se beneficia dos mesmos schemas.
- **Drizzle** é o ORM tanto na API (PostgreSQL) quanto no mobile (expo-sqlite), mas o schema
  de persistência é **separado** dos contratos Zod — contrato é o que cruza a fronteira de
  rede; o schema do banco é detalhe interno de cada lado.

## Consequência

Mudou-se o desenho inicial de `POST /commands` único para REST `/v1/<domain>/<action>`; o
sync do motorista (`POST /v1/sync/push` em lote + `GET /v1/sync/pull?cursor=`) carrega os
**mesmos** comandos REST — sync é batching, não um command-bus à parte.
