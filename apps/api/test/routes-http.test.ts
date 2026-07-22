import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import type { FastifyInstance } from 'fastify'
import type { Response as InjectResponse } from 'light-my-request'
import type postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTokenService } from '../src/auth/token-service'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { accessToken } from '../src/modules/auth/token-types'
import { createCatalogService } from '../src/modules/catalog/service'
import { companies, memberships, users } from '../src/modules/identity/schema'
import { buildApp } from '../src/server'
import { AUTH_FIXTURE, TEST_ACTIVE_KID, TEST_JWKS } from './support/auth'
import { databaseConfigOf } from './support/database-config'

// The tenant this suite acts as — it arrives in the access token (requireCompanyScope), never in the body.
const TENANT = '01890000-0000-7000-8000-000000000099'

// Catalog + identity ids (valid UUIDv7: version nibble 7, variant 8-b).
const DRIVER_USER = '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5a10'
const L1 = '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5a11'
const L2 = '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5a12'
const P1 = '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5a13'
const P2 = '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5a14'
const R1 = '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5a15'
const UNKNOWN = '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5aff'

// Distinct event ids for the versioning/quality commands (each carries its own id).
const ev = (n: string) => `018f3e2a-dddd-7b4e-89ab-1c2d3e4f00${n}`

describe('routes routes (full stack)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let app: FastifyInstance
  let auth: { authorization: string }
  let driverAuth: { authorization: string }

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    const handle = createDb(database)
    sql = handle.sql

    // Seed the tenant, one driver user and an active driver membership — the route's driver_id must
    // reference an active driver in the tenant (direct inserts, like the service suite).
    await handle.db.insert(companies).values({ id: TENANT, name: 'Test Dairy' })
    await handle.db.insert(users).values({
      id: DRIVER_USER,
      name: 'Driver One',
      phoneCountryCode: '55',
      phoneNumber: '11900000001',
    })
    await handle.db.insert(memberships).values({
      id: '018f3e2a-cccc-7b4e-89ab-1c2d3e4f5a20',
      userId: DRIVER_USER,
      companyId: TENANT,
      roles: ['driver'],
      active: true,
    })

    // Two active localities, each with one active producer — so the roster has members to resolve.
    const catalog = createCatalogService(handle.db)
    await catalog.createLocality(TENANT, { id: L1, name: 'Loc One' })
    await catalog.createLocality(TENANT, { id: L2, name: 'Loc Two' })
    await catalog.createProducer(TENANT, {
      id: P1,
      name: 'Sitio Um',
      locality_id: L1,
      active: true,
    })
    await catalog.createProducer(TENANT, {
      id: P2,
      name: 'Sitio Dois',
      locality_id: L2,
      active: true,
    })

    app = buildApp({
      db: handle.db,
      ...AUTH_FIXTURE,
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
    })
    await app.ready()

    // An admin access token scoped to TENANT. requireCompanyScope reads the tenant from the signature only
    // (no db lookup), so session_id/user_id can be any valid uuids.
    const adminToken = await createTokenService(TEST_JWKS, TEST_ACTIVE_KID).encode(
      accessToken,

      {
        session_id: '01890000-0000-7000-8000-0000000000a1',
        user_id: '01890000-0000-7000-8000-0000000000a2',
        company_id: TENANT,
        roles: ['admin'],
      },
      new Date(),
    )
    auth = { authorization: `Bearer ${adminToken}` }

    // A driver-only token for the guard case: requireRole('admin') must refuse it with a 403.
    const driverToken = await createTokenService(TEST_JWKS, TEST_ACTIVE_KID).encode(
      accessToken,

      {
        session_id: '01890000-0000-7000-8000-0000000000b1',
        user_id: DRIVER_USER,
        company_id: TENANT,
        roles: ['driver'],
      },
      new Date(),
    )
    driverAuth = { authorization: `Bearer ${driverToken}` }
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
    headers = auth,
  ): Promise<InjectResponse> => app.inject({ method, url: `/v1/routes${path}`, payload, headers })
  const get = (path: string): Promise<InjectResponse> =>
    app.inject({ method: 'GET', url: `/v1/routes${path}`, headers: auth })

  const createBody = {
    id: R1,
    name: 'Rota Sul',
    weekday: 'tuesday',
    driver_id: DRIVER_USER,
    locality_ids: [L1],
    quality: { tests: [{ type: 'temperature', enabled: true, evidence: 'photo' }] },
  }

  it('create → read → recompose → changelog round-trip over HTTP', async () => {
    const created = await write('POST', '', createBody)
    expect(created.statusCode).toBe(201)
    expect(created.headers.location).toBe(`/v1/routes/${R1}`)
    expect(created.json()).toMatchObject({ name: 'Rota Sul', weekday: 'tuesday' })

    // The route itself IS the canonical representation — the editor no longer receives it twice.
    const model = await get(`/${R1}`)
    expect(model.statusCode).toBe(200)
    expect(model.json().localities.map((l: { id: string }) => l.id)).toEqual([L1])

    const composed = await write('PUT', `/${R1}/localities`, { locality_ids: [L1, L2] })
    expect(composed.statusCode).toBe(200)
    expect(composed.json().localities.map((l: { id: string }) => l.id)).toEqual([L1, L2])

    const changelog = await get(`/${R1}/changelog`)
    expect(changelog.statusCode).toBe(200)
    const added = changelog.json().items.find((i: { type: string }) => i.type === 'add')
    expect(added).toMatchObject({ type: 'add', locality_name: 'Loc Two' })
  })

  it('re-POSTing the same id answers 200 with the existing route, creating nothing', async () => {
    // The guarantee the offline outbox rests on: a retried create is a success, not a 409 the caller
    // would have to decode back into "it already worked" (ADR-0008).
    const retry = await write('POST', '', createBody)
    expect(retry.statusCode).toBe(200)
    expect(retry.json().localities.map((l: { id: string }) => l.id)).toEqual([L1, L2])
  })

  it('form-options is served from the static path, never mistaken for an id', async () => {
    const res = await get('/form-options')
    expect(res.statusCode).toBe(200)
    expect(res.json().available_drivers).toEqual([{ id: DRIVER_USER, name: 'Driver One' }])
    expect('route' in res.json()).toBe(false)
  })

  it('PATCH edits attributes without touching the composition', async () => {
    const res = await write('PATCH', `/${R1}`, { name: 'Rota Sul II' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ name: 'Rota Sul II' })
    expect(res.json().localities.map((l: { id: string }) => l.id)).toEqual([L1, L2])
  })

  it('roster answers the active producers', async () => {
    const res = await get(`/${R1}/roster?date=2026-07-16`)
    expect(res.statusCode).toBe(200)
    const ids = res.json().producers.map((p: { producer_id: string }) => p.producer_id)
    expect(ids).toContain(P1)
    expect(ids).toContain(P2)
  })

  it('a driver token is refused (admin-only)', async () => {
    const res = await write(
      'POST',
      '',
      {
        id: ev('02'),
        name: 'Rota Norte',
        weekday: 'monday',
        driver_id: DRIVER_USER,
        locality_ids: [L1],
        quality: { tests: [] },
      },
      driverAuth,
    )
    expect(res.statusCode).toBe(403)
    expect(res.json()).toMatchObject({ code: 'role required' })
  })

  it('a malformed body is a 400 validation problem', async () => {
    const res = await write('POST', '', {
      id: ev('03'),
      weekday: 'monday',
      driver_id: DRIVER_USER,
      locality_ids: [L1],
      quality: { tests: [] },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toMatchObject({ status: 400, code: 'validation failed' })
  })

  it('unknown route ids are a 404 problem on every read', async () => {
    for (const path of [
      `/${UNKNOWN}`,
      `/${UNKNOWN}/roster?date=2026-07-16`,
      `/${UNKNOWN}/changelog`,
    ]) {
      const res = await get(path)
      expect(res.statusCode, path).toBe(404)
      expect(res.json()).toMatchObject({ code: 'route not found' })
    }
  })
})
