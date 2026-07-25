/**
 * The cases share ONE container and ONE seeded catalog, and they run in file order against a ledger
 * they keep appending to — so the order of the cases is significant. A case that finalises a run, or
 * resolves a conflict for a producer, changes what the cases below it read.
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { runMigrations } from '../../db/migrate'
import { uuidv7 } from '../catalog/repository'
import { createCatalogService } from '../catalog/service'
import { companies, memberships, users } from '../identity/schema'
import { createRoutesService } from '../routes/service'
import { type CollectionQueries, collectionQueries } from './queries'
import { type CollectionService, createCollectionService } from './service'

// Two isolated tenants. Generated once so every test shares the same owners.
const TENANT_A = uuidv7()
const TENANT_B = uuidv7()

// Users seeded in beforeAll. The drivers hold active driver memberships in TENANT_A.
const DRIVER_USER = uuidv7()
const SECOND_DRIVER = uuidv7() // the colleague whose run conflicts with the first
const ADMIN_USER = uuidv7()

// Catalog seeded through the catalog service so the genesis versions exist like production rows.
const LOC_A = uuidv7()
const LOC_B = uuidv7()
const LOC_C = uuidv7() // deliberately OUTSIDE the route: what a live roster read would pull in
const PROD_A1 = uuidv7() // in LOC_A
const PROD_A2 = uuidv7() // in LOC_B
const PROD_C1 = uuidv7() // in LOC_C — never in a run snapshot, so a loose collection may be linked to it

// The route every run starts from — composed of LOC_A + LOC_B, driven by DRIVER_USER.
const ROUTE_A = uuidv7()

const DAY = '2026-07-24'

describe('collection queries (runs list and run detail)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let service: CollectionService
  let routesService: ReturnType<typeof createRoutesService>
  let queries: CollectionQueries

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    service = createCollectionService(db)
    routesService = createRoutesService(db)
    queries = collectionQueries(db)
    const catalog = createCatalogService(db)

    await db.insert(companies).values([
      { id: TENANT_A, name: 'Test Dairy' },
      { id: TENANT_B, name: 'Other Dairy' },
    ])
    await db.insert(users).values([
      { id: DRIVER_USER, name: 'Driver One', phoneCountryCode: '55', phoneNumber: '11900000001' },
      { id: SECOND_DRIVER, name: 'Driver Two', phoneCountryCode: '55', phoneNumber: '11900000002' },
      { id: ADMIN_USER, name: 'Admin Only', phoneCountryCode: '55', phoneNumber: '11900000003' },
    ])
    await db.insert(memberships).values([
      { id: uuidv7(), userId: DRIVER_USER, companyId: TENANT_A, roles: ['driver'], active: true },
      { id: uuidv7(), userId: SECOND_DRIVER, companyId: TENANT_A, roles: ['driver'], active: true },
      { id: uuidv7(), userId: ADMIN_USER, companyId: TENANT_A, roles: ['admin'], active: true },
    ])

    await catalog.createLocality(TENANT_A, { id: LOC_A, name: 'Loc A' })
    await catalog.createLocality(TENANT_A, { id: LOC_B, name: 'Loc B' })
    await catalog.createLocality(TENANT_A, { id: LOC_C, name: 'Loc C' })
    await catalog.createProducer(TENANT_A, {
      id: PROD_A1,
      name: 'Ana',
      locality_id: LOC_A,
      active: true,
    })
    await catalog.createProducer(TENANT_A, {
      id: PROD_A2,
      name: 'Bia',
      locality_id: LOC_B,
      active: true,
    })
    await catalog.createProducer(TENANT_A, {
      id: PROD_C1,
      name: 'Cida',
      locality_id: LOC_C,
      active: true,
    })

    await routesService.createRoute(TENANT_A, {
      id: ROUTE_A,
      name: 'Rota Sul',
      weekday: 'tuesday',
      driver_id: DRIVER_USER,
      locality_ids: [LOC_A, LOC_B],
      quality: { tests: [] },
    })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  /** A fresh started run — most cases need one and none of them care about its id. */
  const startedRun = async (driverId = DRIVER_USER): Promise<string> => {
    const runId = uuidv7()
    await service.startRun(TENANT_A, driverId, {
      id: runId,
      route_id: ROUTE_A,
      collection_date: DAY,
    })
    return runId
  }

  it('the detail lays the snapshot out by locality, telling zero from not-recorded (F3)', async () => {
    const runId = await startedRun()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 120,
    })
    const detail = await queries.runDetail(TENANT_A, runId)
    expect(detail?.route.name).toBe('Rota Sul')
    expect(detail?.driver.name).toBe('Driver One')
    expect(detail?.status).toBe('in_progress')
    expect(detail?.total_liters).toBe(120)
    expect(detail?.recorded_count).toBe(1)
    expect(detail?.pending_count).toBe(1)

    // Ordered by locality name and then producer name — the table has no position column, so without
    // an explicit ORDER BY the screen's row order is whatever postgres felt like returning.
    expect(detail?.localities.map((locality) => locality.locality_name)).toEqual(['Loc A', 'Loc B'])

    const rows = detail?.localities.flatMap((locality) => locality.producers) ?? []
    expect(rows.find((row) => row.producer_id === PROD_A1)).toMatchObject({
      liters: 120,
      replaced: false,
    })
    expect(rows.find((row) => row.producer_id === PROD_A2)).toMatchObject({
      liters: null,
      entry_id: null,
    })
  })

  it('the detail reads the run OWN frozen snapshot, never the route current composition (§3.6)', async () => {
    const runId = await startedRun()
    // The route is recomposed AFTER the run started: LOC_B leaves it and LOC_C joins. A query that
    // resolved the roster live would drop Bia from this run and invent Cida into it.
    await routesService.setLocalities(TENANT_A, ROUTE_A, { locality_ids: [LOC_A, LOC_C] })
    try {
      const detail = await queries.runDetail(TENANT_A, runId)
      const producerIds = (detail?.localities ?? [])
        .flatMap((locality) => locality.producers)
        .map((producer) => producer.producer_id)
      expect(producerIds).toEqual([PROD_A1, PROD_A2])
      expect(detail?.localities.map((locality) => locality.locality_name)).toEqual([
        'Loc A',
        'Loc B',
      ])
      expect(detail?.pending_count).toBe(2)
    } finally {
      // Put the route back so the following cases see the roster the rest of the file assumes.
      await routesService.setLocalities(TENANT_A, ROUTE_A, { locality_ids: [LOC_A, LOC_B] })
    }
  })

  it('the detail shows the dairy value after a conflict resolution, flagged as replaced', async () => {
    const runId = await startedRun()
    const mine = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: mine,
      producer_id: PROD_A1,
      liters: 245,
    })
    const otherRun = await startedRun(SECOND_DRIVER)
    await service.recordEntry(TENANT_A, SECOND_DRIVER, otherRun, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 230,
    })
    await service.resolveConflict(TENANT_A, ADMIN_USER, {
      id: uuidv7(),
      producer_id: PROD_A1,
      collection_date: DAY,
      liters: 240,
    })

    const detail = await queries.runDetail(TENANT_A, runId)
    const row = detail?.localities
      .flatMap((locality) => locality.producers)
      .find((producer) => producer.producer_id === PROD_A1)
    expect(row).toMatchObject({ liters: 240, replaced: true })
    expect(row?.entry_id).not.toBe(mine)
    expect(detail?.total_liters).toBe(240)
  })

  it('a loose collection is listed apart and enters the total only once linked (C6)', async () => {
    const runId = await startedRun()
    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, {
      id: looseId,
      liters: 90,
      note: 'perto do Ipe',
    })

    // A second one, so the ORDER the queue comes back in is asserted rather than assumed: uuidv7
    // means ordering by id is ordering by capture.
    const secondLooseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, {
      id: secondLooseId,
      liters: 30,
    })

    let detail = await queries.runDetail(TENANT_A, runId)
    expect(detail?.total_liters).toBe(0)
    expect(detail?.loose_entries).toEqual([
      {
        entry_id: looseId,
        liters: 90,
        note: 'perto do Ipe',
        occurred_at: expect.any(String),
        producer_id: null,
      },
      {
        entry_id: secondLooseId,
        liters: 30,
        note: null,
        occurred_at: expect.any(String),
        producer_id: null,
      },
    ])

    // PROD_C1 and not a snapshot producer: linking to one the run already carries is what the write
    // side refuses, precisely because it would then be counted on its own line AND as a loose one.
    await service.resolveLooseEntry(TENANT_A, ADMIN_USER, looseId, {
      id: uuidv7(),
      action: 'link',
      producer_id: PROD_C1,
    })
    detail = await queries.runDetail(TENANT_A, runId)
    expect(detail?.total_liters).toBe(90)
    expect(detail?.loose_entries[0]?.producer_id).toBe(PROD_C1)
    // The note and the capture time still come from the driver's ORIGINAL event.
    expect(detail?.loose_entries[0]?.note).toBe('perto do Ipe')
    // The one still waiting keeps its place in the queue, and its litres stay out of the total.
    expect(detail?.loose_entries[1]?.entry_id).toBe(secondLooseId)
  })

  it('an unknown or foreign run reads as null', async () => {
    const runId = await startedRun()
    expect(await queries.runDetail(TENANT_B, runId)).toBeNull()
    expect(await queries.runDetail(TENANT_A, uuidv7())).toBeNull()
  })

  it('the list carries the day totals, the counters and the reopened flag', async () => {
    const runId = await startedRun()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 70,
    })
    await service.finalizeRun(TENANT_A, runId)
    await service.reopenRun(TENANT_A, runId)

    const page = await queries.listRuns(TENANT_A, { date: DAY })
    const summary = page.items.find((item) => item.run_id === runId)
    expect(summary).toMatchObject({
      status: 'in_progress',
      reopened: true,
      delivery: 'pending',
      total_liters: 70,
      recorded_count: 1,
      producers_total: 2,
    })
    expect(summary?.route.name).toBe('Rota Sul')
    expect(summary?.driver.name).toBe('Driver One')
  })

  it('the list and the detail print the SAME total for the same run', async () => {
    const runId = await startedRun()
    const first = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: first,
      producer_id: PROD_A1,
      liters: 100,
    })
    // A re-record supersedes nothing, so the FIRST measurement is still correctable. Correcting the
    // older of the two is what used to make the row and the screen disagree: the summary followed
    // the re-record (120) while the projection followed the correction (90).
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 120,
    })
    await service.correctEntry(TENANT_A, ADMIN_USER, first, { id: uuidv7(), liters: 90 })
    // A linked loose collection too, so the cross-check covers both halves of the arithmetic.
    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: looseId, liters: 20 })
    await service.resolveLooseEntry(TENANT_A, ADMIN_USER, looseId, {
      id: uuidv7(),
      action: 'link',
      producer_id: PROD_C1,
    })

    const detail = await queries.runDetail(TENANT_A, runId)
    const summary = (await queries.listRuns(TENANT_A, { date: DAY })).items.find(
      (item) => item.run_id === runId,
    )
    expect(summary?.total_liters).toBe(detail?.total_liters)
    expect(summary?.recorded_count).toBe(detail?.recorded_count)
    expect(detail?.total_liters).toBe(110)
    expect(detail?.recorded_count).toBe(1)
  })

  it('the list filters by day, route and status, and never crosses tenants', async () => {
    const finalized = await startedRun()
    await service.finalizeRun(TENANT_A, finalized)
    expect((await queries.listRuns(TENANT_A, { date: '2026-01-01' })).items).toEqual([])
    expect((await queries.listRuns(TENANT_B, { date: DAY })).items).toEqual([])
    expect((await queries.listRuns(TENANT_A, { route_id: uuidv7() })).items).toEqual([])

    const byStatus = await queries.listRuns(TENANT_A, { date: DAY, status: 'finalized' })
    // Both halves of a filter: the row that matches is PRESENT, and no row that does not slipped in.
    // Asserting only the second is vacuously true whenever the filter returns nothing at all.
    expect(byStatus.items.map((item) => item.run_id)).toContain(finalized)
    expect(byStatus.items.every((item) => item.status === 'finalized')).toBe(true)
  })

  it('pages by keyset and stops with a null cursor', async () => {
    await startedRun()
    await startedRun()
    const first = await queries.listRuns(TENANT_A, { date: DAY, limit: 1 })
    expect(first.items).toHaveLength(1)
    expect(first.next_cursor).not.toBeNull()

    const second = await queries.listRuns(TENANT_A, {
      date: DAY,
      limit: 1,
      cursor: first.next_cursor ?? undefined,
    })
    expect(second.items[0]?.run_id).not.toBe(first.items[0]?.run_id)

    // Walking to the end must terminate on a null cursor, not on an endless last page.
    const whole = await queries.listRuns(TENANT_A, { date: DAY, limit: 200 })
    expect(whole.next_cursor).toBeNull()
  })

  it('refuses a garbage cursor instead of failing deep in the driver', async () => {
    await expect(queries.listRuns(TENANT_A, { cursor: 'not-a-cursor' })).rejects.toMatchObject({
      name: 'DomainError',
      code: 'validation failed',
    })
    // Well-shaped halves are not enough: both are cast to a typed column, and postgres refuses
    // either one with the same 22P02 the caller would read as a 500.
    await expect(queries.listRuns(TENANT_A, { cursor: `${DAY}|nope` })).rejects.toMatchObject({
      name: 'DomainError',
      code: 'validation failed',
    })
    await expect(
      queries.listRuns(TENANT_A, { cursor: `not-a-day|${uuidv7()}` }),
    ).rejects.toMatchObject({ name: 'DomainError', code: 'validation failed' })
  })
})
