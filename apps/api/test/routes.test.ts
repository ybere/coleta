import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import type { FastifyInstance } from 'fastify'
import type { Response as InjectResponse } from 'light-my-request'
import type postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTokenService } from '../src/auth/token-service'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { accessToken } from '../src/modules/auth/token-types'
import { companies } from '../src/modules/identity/schema'
import { buildApp } from '../src/server'
import { AUTH_FIXTURE, TEST_ACTIVE_KID, TEST_JWKS } from './support/auth'
import { databaseConfigOf } from './support/database-config'

// The tenant this suite acts as. It arrives on every request inside the access token (requireCompanyScope),
// exactly as it will in production — never in the body or query. Valid UUIDv7 literal.
const TENANT = '01890000-0000-7000-8000-000000000099'

// Catalog ids (valid UUIDv7: version nibble 7, variant 8-b).
const L1 = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const L2 = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const P1 = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'
const P2 = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a04'
const UNKNOWN = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5aff'

// Distinct event ids for the commands (each command carries its own id).

describe('catalog routes (full stack)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let app: FastifyInstance
  let auth: { authorization: string }

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    const handle = createDb(database)
    sql = handle.sql
    // Seed the tenant the access token is scoped to, so catalog rows satisfy the company_id FK.
    await handle.db.insert(companies).values({ id: TENANT, name: 'Test Dairy' })
    app = buildApp({
      db: handle.db,
      ...AUTH_FIXTURE,
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
    })
    await app.ready()

    // An admin access token scoped to TENANT — requireCompanyScope reads the tenant from it (signature only,
    // no db lookup), so session_id/user_id can be any valid uuids.
    const token = await createTokenService(TEST_JWKS, TEST_ACTIVE_KID).encode(
      accessToken,

      {
        session_id: '01890000-0000-7000-8000-0000000000a1',
        user_id: '01890000-0000-7000-8000-0000000000a2',
        company_id: TENANT,
        roles: ['admin'],
      },
      new Date(),
    )
    auth = { authorization: `Bearer ${token}` }
  }, 180_000)

  afterAll(async () => {
    await app?.close()
    await sql?.end()
    await container?.stop()
  })

  const write = (
    method: 'POST' | 'PATCH' | 'PUT',
    path: string,
    payload: Record<string, unknown>,
  ): Promise<InjectResponse> =>
    app.inject({ method, url: `/v1/catalog${path}`, payload, headers: auth })
  const get = (path: string): Promise<InjectResponse> =>
    app.inject({ method: 'GET', url: `/v1/catalog${path}`, headers: auth })

  const producerIds = (res: InjectResponse): string[] =>
    res.json().items.map((i: { producer_id: string }) => i.producer_id)
  const localityItem = (res: InjectResponse, id: string) =>
    res.json().items.find((i: { locality_id: string }) => i.locality_id === id)

  it('POST localities creates; re-posting the same id answers 200 with the existing one', async () => {
    const first = await write('POST', '/localities', { id: L1, name: 'Vale Verde' })
    expect(first.statusCode).toBe(201)
    expect(first.headers.location).toBe(`/v1/catalog/localities/${L1}`)
    expect(first.json()).toMatchObject({ locality_id: L1, name: 'Vale Verde' })

    // A retry is a SUCCESS, not a 409 the caller would have to decode back into "it already worked".
    // This is what the offline outbox rests on (ADR-0008).
    const retry = await write('POST', '/localities', { id: L1, name: 'Vale Verde' })
    expect(retry.statusCode).toBe(200)
    expect(retry.json()).toMatchObject({ locality_id: L1, name: 'Vale Verde' })
  })

  it('POST localities creates a second locality', async () => {
    const res = await write('POST', '/localities', { id: L2, name: 'Morro Alto' })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ locality_id: L2, name: 'Morro Alto' })
  })

  it('POST producers (active) into the locality answers 201 with the producer', async () => {
    const res = await write('POST', '/producers', {
      id: P1,
      name: 'Sitio Bela Vista',
      locality_id: L1,
      active: true,
    })
    expect(res.statusCode).toBe(201)
    expect(res.headers.location).toBe(`/v1/catalog/producers/${P1}`)
    expect(res.json()).toMatchObject({ producer_id: P1, locality_id: L1, active: true })
  })

  it('GET producers returns the list-item shape, active_total and supports search + active filters', async () => {
    const res = await get('/producers')
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.active_total).toBe(1)
    const item = body.items.find((i: { producer_id: string }) => i.producer_id === P1)
    expect(item).toEqual({
      producer_id: P1,
      name: 'Sitio Bela Vista',
      locality: { id: L1, name: 'Vale Verde' },
      active: true,
    })

    const byName = await get('/producers?search=Bela')
    expect(producerIds(byName)).toContain(P1)

    const byLocality = await get('/producers?search=Vale')
    expect(producerIds(byLocality)).toContain(P1)

    const inactiveOnly = await get('/producers?active=false')
    expect(producerIds(inactiveOnly)).not.toContain(P1)
  })

  it('GET producers/{id} returns the detail DTO; an unknown id is a 404 problem', async () => {
    const res = await get(`/producers/${P1}`)
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      producer_id: P1,
      name: 'Sitio Bela Vista',
      locality_id: L1,
      locality_name: 'Vale Verde',
      active: true,
    })

    const missing = await get(`/producers/${UNKNOWN}`)
    expect(missing.statusCode).toBe(404)
    expect(missing.json()).toMatchObject({ code: 'producer not found' })
  })

  it('PATCH producers/{id} edits attributes and answers with the updated resource', async () => {
    const res = await write('PATCH', `/producers/${P1}`, { phone: '+5511999998888' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ producer_id: P1, phone: '+5511999998888' })
  })

  it('PUT producers/{id}/active false removes it from active=true and updates active_total', async () => {
    const res = await write('PUT', `/producers/${P1}/active`, { active: false })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ producer_id: P1, active: false })

    const onlyActive = await get('/producers?active=true')
    expect(producerIds(onlyActive)).not.toContain(P1)
    expect(onlyActive.json().active_total).toBe(0)
  })

  it('PUT producers/{id}/locality relocates it; the answer already reflects it', async () => {
    const res = await write('PUT', `/producers/${P1}/locality`, { locality_id: L2 })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ locality_id: L2, locality_name: 'Morro Alto' })
  })

  it('PUT producers/{id}/locality with the locality it already has is idempotent, not an error', async () => {
    const res = await write('PUT', `/producers/${P1}/locality`, { locality_id: L2 })
    expect(res.statusCode).toBe(200)
    expect(res.json().locality_id).toBe(L2)
  })

  it('GET localities carries producers_count only when include_count=true', async () => {
    const withCount = await get('/localities?include_count=true')
    expect(withCount.statusCode).toBe(200)
    const counted = localityItem(withCount, L2)
    expect(typeof counted.producers_count).toBe('number')

    const withoutCount = await get('/localities')
    expect(withoutCount.statusCode).toBe(200)
    const plain = localityItem(withoutCount, L2)
    expect(plain.producers_count).toBeUndefined()
  })

  it('GET localities/{id} returns the detail with linked_producers chips and never a version field', async () => {
    const res = await get(`/localities/${L2}`)
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.locality_id).toBe(L2)
    expect(body.linked_producers).toContainEqual({ producer_id: P1, name: 'Sitio Bela Vista' })
    expect(JSON.stringify(body)).not.toContain('version')
  })

  it('PUT localities/{id}/active false with an active producer is a 409 problem', async () => {
    const created = await write('POST', '/producers', {
      id: P2,
      name: 'Sitio Boa Esperanca',
      locality_id: L2,
      active: true,
    })
    expect(created.statusCode).toBe(201)

    const res = await write('PUT', `/localities/${L2}/active`, { active: false })
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'locality has active producers' })
  })

  it('a malformed body is a 400 validation problem', async () => {
    const res = await write('POST', '/producers', { id: P1, locality_id: L1 })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toMatchObject({ status: 400, code: 'validation failed' })
  })
})
