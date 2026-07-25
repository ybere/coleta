import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import type { FastifyInstance } from 'fastify'
import type { Response as InjectResponse } from 'light-my-request'
import type postgres from 'postgres'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTokenService } from '../src/auth/token-service'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { accessToken } from '../src/modules/auth/token-types'
import { createCatalogService } from '../src/modules/catalog/service'
import { companies, memberships, users } from '../src/modules/identity/schema'
import { createRoutesService } from '../src/modules/routes/service'
import { buildApp } from '../src/server'
import { AUTH_FIXTURE, TEST_ACTIVE_KID, TEST_JWKS } from './support/auth'
import { databaseConfigOf } from './support/database-config'

// The tenant this suite acts as — it arrives in the access token (requireCompanyScope), never in the body.
const TENANT = '01890000-0000-7000-8000-0000000000e9'

const DRIVER_USER = '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a10'
const ADMIN_USER = '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a11'
const L1 = '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a12'
const L2 = '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a13'
const PRODUCER = '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a14'
/** Active in the tenant but in a locality the route does not carry — never in a run snapshot. */
const FOREIGN_PRODUCER = '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a15'
const ROUTE = '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a16'
const UNKNOWN = '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5aff'

const DATE = '2026-07-24'

/** Distinct event ids — every collection command carries the uuidv7 the client minted. */
const ev = (n: string) => `018f3e2a-ffff-7b4e-89ab-1c2d3e4f00${n}`

describe('collection routes (full stack)', () => {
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

    await handle.db.insert(companies).values({ id: TENANT, name: 'Test Dairy' })
    // Both token subjects are real users: `driver_id` on a run and `author_id` on every event are
    // foreign keys, and both are stamped from the token — never from a payload.
    await handle.db.insert(users).values([
      { id: DRIVER_USER, name: 'Driver One', phoneCountryCode: '+55', phoneNumber: '11900000001' },
      { id: ADMIN_USER, name: 'Admin One', phoneCountryCode: '+55', phoneNumber: '11900000002' },
    ])
    await handle.db.insert(memberships).values([
      {
        id: '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a20',
        userId: DRIVER_USER,
        companyId: TENANT,
        roles: ['driver'],
        active: true,
      },
      {
        id: '018f3e2a-eeee-7b4e-89ab-1c2d3e4f5a21',
        userId: ADMIN_USER,
        companyId: TENANT,
        roles: ['admin'],
        active: true,
      },
    ])

    const catalog = createCatalogService(handle.db)
    await catalog.createLocality(TENANT, { id: L1, name: 'Loc One' })
    await catalog.createLocality(TENANT, { id: L2, name: 'Loc Two' })
    await catalog.createProducer(TENANT, {
      id: PRODUCER,
      name: 'Sitio Um',
      locality_id: L1,
      active: true,
    })
    await catalog.createProducer(TENANT, {
      id: FOREIGN_PRODUCER,
      name: 'Sitio Fora',
      locality_id: L2,
      active: true,
    })

    // One route over L1 only, so PRODUCER is in every snapshot and FOREIGN_PRODUCER never is.
    await createRoutesService(handle.db).createRoute(TENANT, {
      id: ROUTE,
      name: 'Rota Sul',
      weekday: 'friday',
      driver_id: DRIVER_USER,
      locality_ids: [L1],
      quality: { tests: [] },
    })

    app = buildApp({
      db: handle.db,
      ...AUTH_FIXTURE,
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
    })
    await app.ready()

    const tokens = createTokenService(TEST_JWKS, TEST_ACTIVE_KID)
    const mint = (roles: ('admin' | 'driver')[], user: string) =>
      tokens.encode(
        accessToken,
        {
          session_id: '01890000-0000-7000-8000-0000000000a1',
          user_id: user,
          company_id: TENANT,
          roles,
        },
        new Date(),
      )
    auth = { authorization: `Bearer ${await mint(['admin'], ADMIN_USER)}` }
    driverAuth = { authorization: `Bearer ${await mint(['driver'], DRIVER_USER)}` }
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
  ): Promise<InjectResponse> =>
    app.inject({ method, url: `/v1/collection${path}`, payload, headers })
  const get = (path: string, headers = auth): Promise<InjectResponse> =>
    app.inject({ method: 'GET', url: `/v1/collection${path}`, headers })

  const startedRunOverHttp = async (): Promise<string> => {
    const id = uuidv7()
    await write('POST', '/runs', { id, route_id: ROUTE, collection_date: DATE }, driverAuth)
    return id
  }

  it('the driver runs the whole field flow over HTTP, and each write answers with the run', async () => {
    const runId = ev('01')
    const started = await write(
      'POST',
      '/runs',
      {
        id: runId,
        route_id: ROUTE,
        collection_date: DATE,
      },
      driverAuth,
    )
    expect(started.statusCode).toBe(201)
    expect(started.headers.location).toBe(`/v1/collection/runs/${runId}`)
    expect(started.json()).toMatchObject({ run_id: runId, status: 'in_progress', total_liters: 0 })

    const recorded = await write(
      'POST',
      `/runs/${runId}/entries`,
      {
        id: ev('02'),
        producer_id: PRODUCER,
        liters: 120,
      },
      driverAuth,
    )
    expect(recorded.statusCode).toBe(201)
    expect(recorded.json()).toMatchObject({ total_liters: 120, recorded_count: 1 })

    const finalized = await write('POST', `/runs/${runId}/finalization`, {}, driverAuth)
    expect(finalized.statusCode).toBe(200)
    expect(finalized.json()).toMatchObject({ status: 'finalized' })

    const delivered = await write('PUT', `/runs/${runId}/delivery`, { delivered: true }, driverAuth)
    expect(delivered.json()).toMatchObject({ delivery: 'delivered' })
  })

  it('a replayed start answers 200 with the same run, never 409 (ADR-0008)', async () => {
    const body = { id: ev('03'), route_id: ROUTE, collection_date: DATE }
    expect((await write('POST', '/runs', body, driverAuth)).statusCode).toBe(201)
    const replay = await write('POST', '/runs', body, driverAuth)
    expect(replay.statusCode).toBe(200)
    expect(replay.json()).toMatchObject({ run_id: body.id })
  })

  it('refusals leave as problem+json with a switchable code', async () => {
    const missing = await get(`/runs/${UNKNOWN}`)
    expect(missing.statusCode).toBe(404)
    expect(missing.headers['content-type']).toContain('application/problem+json')
    expect(missing.json()).toMatchObject({ code: 'run not found', status: 404 })

    const runId = await startedRunOverHttp()
    const outsider = await write(
      'POST',
      `/runs/${runId}/entries`,
      {
        id: ev('04'),
        producer_id: FOREIGN_PRODUCER,
        liters: 10,
      },
      driverAuth,
    )
    expect(outsider.statusCode).toBe(409)
    expect(outsider.json()).toMatchObject({ code: 'producer not in run snapshot' })
  })

  it('the roles split the surface: the driver records, the admin corrects and reads', async () => {
    const runId = await startedRunOverHttp()
    const entryId = ev('05')
    await write(
      'POST',
      `/runs/${runId}/entries`,
      {
        id: entryId,
        producer_id: PRODUCER,
        liters: 50,
      },
      driverAuth,
    )

    // A driver may not correct, reopen or read the queues.
    expect(
      (
        await write(
          'POST',
          `/entries/${entryId}/corrections`,
          { id: ev('06'), liters: 40 },
          driverAuth,
        )
      ).statusCode,
    ).toBe(403)
    expect((await write('POST', `/runs/${runId}/reopening`, {}, driverAuth)).statusCode).toBe(403)
    expect(
      (await app.inject({ method: 'GET', url: '/v1/collection/conflicts', headers: driverAuth }))
        .statusCode,
    ).toBe(403)

    // An admin may not record in the field — origin is the action-role, not a preference.
    expect(
      (
        await write('POST', `/runs/${runId}/entries`, {
          id: ev('07'),
          producer_id: PRODUCER,
          liters: 1,
        })
      ).statusCode,
    ).toBe(403)

    const corrected = await write('POST', `/entries/${entryId}/corrections`, {
      id: ev('08'),
      liters: 40,
    })
    expect(corrected.statusCode).toBe(201)
    expect(corrected.json()).toMatchObject({ total_liters: 40 })
  })

  /**
   * The one place in this slice where two uuids of the SAME shape sit in one request: the PATH names the
   * entry being replaced, the BODY names the NEW event being minted. A handler that swapped them would
   * compile and run, so this pins the direction three ways — the value moves to the body's id, the
   * path's entry is now superseded, and the body's id is what the next correction must address.
   */
  it('the path names the entry being corrected; the body names the NEW event', async () => {
    const runId = await startedRunOverHttp()
    const target = ev('12')
    await write(
      'POST',
      `/runs/${runId}/entries`,
      { id: target, producer_id: PRODUCER, liters: 70 },
      driverAuth,
    )

    const minted = ev('13')
    const corrected = await write('POST', `/entries/${target}/corrections`, {
      id: minted,
      liters: 5,
    })
    expect(corrected.statusCode).toBe(201)
    const row = corrected
      .json()
      .localities.flatMap((locality: { producers: unknown[] }) => locality.producers)
      .find((producer: { producer_id: string }) => producer.producer_id === PRODUCER)
    // The value is held by the event the BODY named, not by the one the PATH named.
    expect(row).toMatchObject({ entry_id: minted, liters: 5 })

    // The PATH's entry is the one that was superseded — correcting it again is refused.
    const again = await write('POST', `/entries/${target}/corrections`, { id: ev('14'), liters: 6 })
    expect(again.statusCode).toBe(409)
    expect(again.json()).toMatchObject({ code: 'entry already superseded' })

    // …and the BODY's event is the current one, so it is what a further correction addresses.
    const third = await write('POST', `/entries/${minted}/corrections`, { id: ev('15'), liters: 7 })
    expect(third.statusCode).toBe(201)
    expect(third.json()).toMatchObject({ total_liters: 7 })
  })

  it('a loose collection is the driver’s, its resolution is the admin’s, and it answers the queue', async () => {
    const runId = await startedRunOverHttp()
    const loose = ev('16')
    const recorded = await write(
      'POST',
      `/runs/${runId}/loose-entries`,
      { id: loose, liters: 33, note: 'portao fechado' },
      driverAuth,
    )
    expect(recorded.statusCode).toBe(201)
    // Out of every total until the admin decides (C6) — the run's own numbers do not move.
    expect(recorded.json()).toMatchObject({ total_liters: 0 })
    expect(recorded.json().loose_entries).toMatchObject([{ entry_id: loose, liters: 33 }])

    const queued = await get('/loose-entries')
    expect(queued.statusCode).toBe(200)
    expect(queued.json().items.map((item: { entry_id: string }) => item.entry_id)).toContain(loose)

    // Same path/body split as a correction: the PATH is the loose entry, the BODY mints the decision.
    const resolved = await write('POST', `/loose-entries/${loose}/resolution`, {
      id: ev('17'),
      action: 'discard',
    })
    expect(resolved.statusCode).toBe(201)
    // A resolution belongs to no run, so it answers the QUEUE it just changed.
    expect(resolved.json()).toMatchObject({ pending_total: expect.any(Number) })
    expect(resolved.json().items.map((item: { entry_id: string }) => item.entry_id)).not.toContain(
      loose,
    )
  })

  it('the queues answer their own shape, and a resolution returns the refreshed queue', async () => {
    const conflicts = await get('/conflicts')
    expect(conflicts.statusCode).toBe(200)
    expect(conflicts.json()).toMatchObject({
      items: expect.any(Array),
      pending_total: expect.any(Number),
    })

    const loose = await get('/loose-entries')
    expect(loose.statusCode).toBe(200)
    expect(loose.json()).toMatchObject({ pending_liters: expect.any(Number) })
  })

  it('resolving the conflict answers the refreshed conflicts queue, now empty', async () => {
    // Three runs have recorded PRODUCER on the same day by now, so the pair is open.
    const before = await get('/conflicts')
    expect(before.json().pending_total).toBeGreaterThan(0)

    const resolved = await write('POST', '/resolutions', {
      id: ev('18'),
      producer_id: PRODUCER,
      collection_date: DATE,
      liters: 100,
    })
    expect(resolved.statusCode).toBe(201)
    expect(resolved.json()).toMatchObject({ items: [], pending_total: 0 })
  })

  it('the runs list is the admin’s, and it carries the run summaries', async () => {
    const list = await get(`/runs?date=${DATE}`)
    expect(list.statusCode).toBe(200)
    expect(list.json().items.map((item: { run_id: string }) => item.run_id)).toContain(ev('01'))
  })

  it('an admin may finalize and reopen a run the driver left open', async () => {
    const runId = await startedRunOverHttp()
    expect((await write('POST', `/runs/${runId}/finalization`, {})).json()).toMatchObject({
      status: 'finalized',
    })
    const reopened = await write('POST', `/runs/${runId}/reopening`, {})
    expect(reopened.statusCode).toBe(200)
    expect(reopened.json()).toMatchObject({ status: 'in_progress', reopened: true })

    // The delivery is the other act both roles perform.
    const delivered = await write('PUT', `/runs/${runId}/delivery`, { delivered: true })
    expect(delivered.json()).toMatchObject({ delivery: 'delivered' })
  })

  it('every admin-only endpoint refuses a driver token', async () => {
    const runId = await startedRunOverHttp()
    const forbidden: [() => Promise<InjectResponse>, string][] = [
      [() => get('/runs', driverAuth), 'GET /runs'],
      [() => get(`/runs/${runId}`, driverAuth), 'GET /runs/{id}'],
      [() => get('/loose-entries', driverAuth), 'GET /loose-entries'],
      [
        () =>
          write(
            'POST',
            '/resolutions',
            { id: ev('19'), producer_id: PRODUCER, collection_date: DATE, liters: 1 },
            driverAuth,
          ),
        'POST /resolutions',
      ],
      [
        () =>
          write(
            'POST',
            `/loose-entries/${ev('16')}/resolution`,
            { id: ev('20'), action: 'discard' },
            driverAuth,
          ),
        'POST /loose-entries/{id}/resolution',
      ],
    ]
    for (const [call, label] of forbidden) {
      const res = await call()
      expect(res.statusCode, label).toBe(403)
      expect(res.json(), label).toMatchObject({ code: 'role required' })
    }
  })

  it('the field writes refuse an admin token', async () => {
    const runId = await startedRunOverHttp()
    const started = await write('POST', '/runs', {
      id: ev('21'),
      route_id: ROUTE,
      collection_date: DATE,
    })
    expect(started.statusCode).toBe(403)
    const loose = await write('POST', `/runs/${runId}/loose-entries`, { id: ev('22'), liters: 5 })
    expect(loose.statusCode).toBe(403)
  })

  it('every endpoint is behind the tenant guard', async () => {
    const runId = await startedRunOverHttp()
    const noAuth = await app.inject({ method: 'GET', url: `/v1/collection/runs/${runId}` })
    expect(noAuth.statusCode).toBe(401)

    const write401 = await app.inject({
      method: 'POST',
      url: '/v1/collection/runs',
      payload: { id: ev('23'), route_id: ROUTE, collection_date: DATE },
    })
    expect(write401.statusCode).toBe(401)
  })
})
