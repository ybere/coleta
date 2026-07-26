/**
 * Inside a `describe`, the cases share ONE container and ONE seeded catalog, and they run in file order
 * against a ledger they keep appending to — so the order of the cases is significant. A case that
 * finalises a run, or resolves a conflict for a producer, changes what the cases below it read.
 *
 * The two describes do NOT share that ledger: `bootFixture` gives each its own. The queues are derived
 * from every event ever written, so what a run case leaves behind is not extra pressure on a queue case,
 * only noise it would have to spell out.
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
import { collectionEvents } from './schema'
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

// TENANT_B's own catalog. It exists so the OTHER tenant can write a collection event of its own —
// without one, the `replacement.company_id` filter that keeps a foreign event from closing a conflict
// here has nothing to be tested against, and deleting it from the SQL leaves the suite green.
const LOC_OTHER = uuidv7()
const PROD_OTHER = uuidv7()

// The route every run starts from — composed of LOC_A + LOC_B, driven by DRIVER_USER.
const ROUTE_A = uuidv7()

const DAY = '2026-07-24'

/**
 * One migrated container plus the world every case stands on: two tenants, three users, the catalog and
 * the route the runs start from. Each `describe` boots its OWN, because the cases inside a describe are
 * order-coupled — and the queue cases below need a ledger nobody has appended to yet, or the pairs they
 * assert about arrive already carrying the measurements the run cases left behind.
 */
const bootFixture = async () => {
  const container = await new PostgreSqlContainer('postgres:16-alpine').start()
  const database = databaseConfigOf(container)
  await runMigrations(database)
  const sql = postgres(database)
  const db = drizzle(sql)
  const service = createCollectionService(db)
  const routesService = createRoutesService(db)
  const queries = collectionQueries(db)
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

  await catalog.createLocality(TENANT_B, { id: LOC_OTHER, name: 'Loc Other' })
  await catalog.createProducer(TENANT_B, {
    id: PROD_OTHER,
    name: 'Outra',
    locality_id: LOC_OTHER,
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
  return { container, sql, db, catalog, service, routesService, queries }
}

type Fixture = Awaited<ReturnType<typeof bootFixture>>

/** A fresh started run — most cases need one and none of them care about its id. */
const startedRun = async (service: CollectionService, driverId = DRIVER_USER): Promise<string> => {
  const runId = uuidv7()
  await service.startRun(TENANT_A, driverId, {
    id: runId,
    route_id: ROUTE_A,
    collection_date: DAY,
  })
  return runId
}

describe('collection queries (runs list and run detail)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let service: CollectionService
  let routesService: ReturnType<typeof createRoutesService>
  let catalog: Fixture['catalog']
  let queries: CollectionQueries

  beforeAll(async () => {
    const fixture: Fixture = await bootFixture()
    container = fixture.container
    sql = fixture.sql
    catalog = fixture.catalog
    service = fixture.service
    routesService = fixture.routesService
    queries = fixture.queries
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  it('the detail lays the snapshot out by locality, telling zero from not-recorded (F3)', async () => {
    const runId = await startedRun(service)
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
    const runId = await startedRun(service)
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
    const runId = await startedRun(service)
    const mine = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: mine,
      producer_id: PROD_A1,
      liters: 245,
    })
    const otherRun = await startedRun(service, SECOND_DRIVER)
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
    const runId = await startedRun(service)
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
    const runId = await startedRun(service)
    expect(await queries.runDetail(TENANT_B, runId)).toBeNull()
    expect(await queries.runDetail(TENANT_A, uuidv7())).toBeNull()
  })

  it('the list carries the day totals, the counters and the reopened flag', async () => {
    const runId = await startedRun(service)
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
    const runId = await startedRun(service)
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
    const finalized = await startedRun(service)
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
    await startedRun(service)
    await startedRun(service)
    const first = await queries.listRuns(TENANT_A, { date: DAY, limit: 1 })
    expect(first.items).toHaveLength(1)
    expect(first.next_cursor).not.toBeNull()

    const second = await queries.listRuns(TENANT_A, {
      date: DAY,
      limit: 1,
      cursor: first.next_cursor ?? undefined,
    })
    // The LENGTH first: `undefined !== <uuid>` is true, so the inequality below passes on an EMPTY
    // page 2 — which is exactly what inverting the keyset predicate, or swapping the tuple halves,
    // produces. The assertion meant to prove page 2 exists proved nothing without this.
    expect(second.items).toHaveLength(1)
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

  /**
   * The snapshot copies the two NAMES, and that is half the reason the table exists (§3.6): renaming a
   * producer or a locality must never rewrite a run that already happened. The COMPOSITION half of the
   * rule is pinned above; the NAME half was not, so swapping the snapshot read for a live join left
   * every suite green while every past run silently took today's names.
   */
  it('the detail keeps the names FROZEN at start, so a rename never rewrites a past run (§3.6)', async () => {
    const runId = await startedRun(service)
    await catalog.patchProducer(TENANT_A, PROD_A1, { name: 'Ana Maria' })
    await catalog.patchLocality(TENANT_A, LOC_A, { name: 'Loc A Nova' })
    try {
      const detail = await queries.runDetail(TENANT_A, runId)
      expect(detail?.localities.map((locality) => locality.locality_name)).toEqual([
        'Loc A',
        'Loc B',
      ])
      expect(
        detail?.localities
          .flatMap((locality) => locality.producers)
          .find((producer) => producer.producer_id === PROD_A1)?.name,
      ).toBe('Ana')

      // A run started AFTER the rename carries the new names — the freeze is per run, not a cache.
      const fresh = await queries.runDetail(TENANT_A, await startedRun(service))
      expect(fresh?.localities.map((locality) => locality.locality_name)).toEqual([
        'Loc A Nova',
        'Loc B',
      ])
      expect(
        fresh?.localities
          .flatMap((locality) => locality.producers)
          .find((producer) => producer.producer_id === PROD_A1)?.name,
      ).toBe('Ana Maria')
    } finally {
      // The rest of the file reads these names.
      await catalog.patchProducer(TENANT_A, PROD_A1, { name: 'Ana' })
      await catalog.patchLocality(TENANT_A, LOC_A, { name: 'Loc A' })
    }
  })

  /**
   * Homonyms exist in a dairy — two "Sítio São José", two "Zé". The frozen roster is read by `run_id`
   * alone, which the primary key `(run_id, producer_id)` serves in PRODUCER-ID order: with the two
   * localities sharing a name, sorting by name alone leaves that order untouched, so the GROUPS come
   * out in whatever order the producer ids happen to interleave them. Below, the second locality owns
   * the smallest producer id, and without `asc(locality_id)` it wins the first block — the same screen
   * reshuffled by nothing but a catalog accident.
   *
   * `asc(producer_id)` is the same rule one level down. It cannot be caught here today, because the
   * primary key already delivers that order; it is written so the read stays deterministic if the key
   * or the plan ever changes, which is the only thing holding it up now.
   */
  it('orders the detail deterministically when two localities share a name', async () => {
    const backdated = () => uuidv7({ msecs: Date.now() - 86_400_000 })
    // The LOW-id locality deliberately holds the HIGH-id producers, so producer order and locality
    // order disagree — which is exactly when the tie-break decides the screen.
    const localityLow = backdated()
    const localityHigh = uuidv7()
    const producerAlone = backdated()
    const producerOne = uuidv7()
    const producerTwo = uuidv7()
    const routeId = uuidv7()

    await catalog.createLocality(TENANT_A, { id: localityLow, name: 'Loc Gemea' })
    await catalog.createLocality(TENANT_A, { id: localityHigh, name: 'Loc Gemea' })
    for (const [id, localityId] of [
      [producerAlone, localityHigh],
      [producerOne, localityLow],
      [producerTwo, localityLow],
    ] as const) {
      await catalog.createProducer(TENANT_A, {
        id,
        name: 'Homonimo',
        locality_id: localityId,
        active: true,
      })
    }
    await routesService.createRoute(TENANT_A, {
      id: routeId,
      name: 'Rota Gemea',
      weekday: 'tuesday',
      driver_id: DRIVER_USER,
      locality_ids: [localityLow, localityHigh],
      quality: { tests: [] },
    })
    const runId = uuidv7()
    await service.startRun(TENANT_A, DRIVER_USER, {
      id: runId,
      route_id: routeId,
      collection_date: DAY,
    })

    const detail = await queries.runDetail(TENANT_A, runId)
    expect(detail?.localities.map((locality) => locality.locality_id)).toEqual([
      localityLow,
      localityHigh,
    ])
    expect(detail?.localities[0]?.producers.map((producer) => producer.producer_id)).toEqual([
      producerOne,
      producerTwo,
    ])
  })
})

/**
 * The two admin queues, on their OWN container. They are DERIVED from the ledger, so what they answer is
 * a function of every event written before them — and the cases above deliberately leave (Ana, 2026-07-24)
 * carrying a resolution and two late measurements. Sharing that ledger would not make these cases
 * stricter, only unreadable: "two measurements from different runs" cannot be asserted on a pair that
 * already holds five.
 */
describe('collection queues (open conflicts and pending loose collections)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: Fixture['db']
  let service: CollectionService
  let queries: CollectionQueries

  beforeAll(async () => {
    const fixture: Fixture = await bootFixture()
    container = fixture.container
    sql = fixture.sql
    db = fixture.db
    service = fixture.service
    queries = fixture.queries
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  it('a conflict is two current measurements from DIFFERENT runs, with every measurement listed (C3)', async () => {
    const runOne = await startedRun(service)
    const runTwo = await startedRun(service, SECOND_DRIVER)
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 245,
    })
    await service.recordEntry(TENANT_A, SECOND_DRIVER, runTwo, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 230,
    })

    const page = await queries.listConflicts(TENANT_A, {})
    const conflict = page.items.find((item) => item.producer.id === PROD_A1)
    expect(conflict?.collection_date).toBe('2026-07-24')
    expect(conflict?.locality_name.length).toBeGreaterThan(0)
    expect(conflict?.measurements.map((m) => m.liters).sort()).toEqual([230, 245])
    expect(conflict?.measurements.map((m) => m.driver?.name).sort()).toEqual([
      'Driver One',
      'Driver Two',
    ])
    expect(page.pending_total).toBeGreaterThanOrEqual(1)
  })

  it('two measurements in the SAME run are not a conflict — the last one simply wins (tela 06)', async () => {
    const runId = await startedRun(service)
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: uuidv7(),
      producer_id: PROD_A2,
      liters: 10,
    })
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: uuidv7(),
      producer_id: PROD_A2,
      liters: 20,
    })
    const page = await queries.listConflicts(TENANT_A, {})
    expect(page.items.some((item) => item.producer.id === PROD_A2)).toBe(false)
  })

  it('a resolved conflict leaves the queue', async () => {
    const runOne = await startedRun(service)
    const runTwo = await startedRun(service, SECOND_DRIVER)
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 245,
    })
    await service.recordEntry(TENANT_A, SECOND_DRIVER, runTwo, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 230,
    })
    await service.resolveConflict(TENANT_A, ADMIN_USER, {
      id: uuidv7(),
      producer_id: PROD_A1,
      collection_date: '2026-07-24',
      liters: 240,
    })
    const page = await queries.listConflicts(TENANT_A, {})
    expect(page.items.some((item) => item.producer.id === PROD_A1)).toBe(false)
  })

  it('a resolution is a PART of its own: a late entry re-opens the pair, listed without a driver', async () => {
    const late = await startedRun(service, SECOND_DRIVER)
    await service.recordEntry(TENANT_A, SECOND_DRIVER, late, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 250,
    })

    // The resolution the case above wrote (240) plus the late measurement: two parts, so the pair is
    // open AGAIN. Counting the resolution as no part at all is what used to strand it — the queue said
    // "resolved" while the ledger held two current values.
    const page = await queries.listConflicts(TENANT_A, {})
    const conflict = page.items.find((item) => item.producer.id === PROD_A1)
    expect(conflict?.measurements.map((m) => m.liters).sort()).toEqual([240, 250])

    // The run-less part is LISTED, with the absent run told honestly rather than dropped — dropping it
    // would leave a one-measurement "conflict" on screen and contradict pending_total.
    const resolution = conflict?.measurements.find((m) => m.liters === 240)
    expect(resolution?.driver).toBeNull()
    expect(resolution?.route_name).toBeNull()
    expect(conflict?.measurements.find((m) => m.liters === 250)?.driver?.name).toBe('Driver Two')

    // And the endpoint agrees with the queue: what the queue calls open, `resolveConflict` resolves.
    await expect(
      service.resolveConflict(TENANT_A, ADMIN_USER, {
        id: uuidv7(),
        producer_id: PROD_A1,
        collection_date: DAY,
        liters: 248,
      }),
    ).resolves.toEqual({ created: true })
  })

  it('the loose queue carries the badge numbers and the driver context (tela 27)', async () => {
    const runId = await startedRun(service)
    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, {
      id: looseId,
      liters: 120,
      note: 'Sitio do Joao',
      locality_id: LOC_A,
    })
    const page = await queries.listLooseEntries(TENANT_A, {})
    const item = page.items.find((row) => row.entry_id === looseId)
    expect(item).toMatchObject({
      liters: 120,
      collection_date: '2026-07-24',
      note: 'Sitio do Joao',
    })
    expect(item?.driver.name).toBe('Driver One')
    expect(item?.route.name).toBe('Rota Sul')
    expect(item?.locality_name).not.toBeNull()
    expect(page.pending_total).toBeGreaterThanOrEqual(1)
    expect(page.pending_liters).toBeGreaterThanOrEqual(120)
  })

  it('a linked or discarded loose collection leaves the queue (F10)', async () => {
    const runId = await startedRun(service)
    const linked = uuidv7()
    const discarded = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: linked, liters: 40 })
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: discarded, liters: 30 })
    // PROD_C1, OUTSIDE the run's frozen snapshot: linking to a producer the run already carries is what
    // the write side refuses, precisely because the litres would then be counted twice.
    await service.resolveLooseEntry(TENANT_A, ADMIN_USER, linked, {
      id: uuidv7(),
      action: 'link',
      producer_id: PROD_C1,
    })
    await service.resolveLooseEntry(TENANT_A, ADMIN_USER, discarded, {
      id: uuidv7(),
      action: 'discard',
    })

    const page = await queries.listLooseEntries(TENANT_A, {})
    const ids = page.items.map((item) => item.entry_id)
    expect(ids).not.toContain(linked)
    // The discard is itself producer-less: it stays out because its zero has nothing to review.
    expect(ids).not.toContain(discarded)
  })

  it('the loose queue pages by keyset, sizes the badge over the WHOLE queue, and refuses a garbage cursor', async () => {
    const runId = await startedRun(service)
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: uuidv7(), liters: 15 })
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: uuidv7(), liters: 25 })

    const first = await queries.listLooseEntries(TENANT_A, { limit: 1 })
    expect(first.items).toHaveLength(1)
    expect(first.next_cursor).not.toBeNull()
    // Three pending (120 + 15 + 25) behind a page of ONE: the badge counts the queue, not the page, so
    // a counter built from the paged query would answer 2 here and under-report the backlog forever.
    expect(first.pending_total).toBe(3)
    expect(first.pending_liters).toBe(160)

    const second = await queries.listLooseEntries(TENANT_A, {
      limit: 1,
      cursor: first.next_cursor ?? undefined,
    })
    // Same trap as the runs list: without the length, an empty page 2 satisfies the inequality.
    expect(second.items).toHaveLength(1)
    expect(second.items[0]?.entry_id).not.toBe(first.items[0]?.entry_id)
    expect(second.pending_total).toBe(3)

    // Walking to the end must terminate on a null cursor, not on an endless last page.
    expect((await queries.listLooseEntries(TENANT_A, { limit: 200 })).next_cursor).toBeNull()
    expect((await queries.listConflicts(TENANT_A, { limit: 200 })).next_cursor).toBeNull()

    for (const cursor of ['not-a-cursor', `${DAY}|nope`, `not-a-day|${uuidv7()}`]) {
      await expect(queries.listConflicts(TENANT_A, { cursor })).rejects.toMatchObject({
        name: 'DomainError',
        code: 'validation failed',
      })
      await expect(queries.listLooseEntries(TENANT_A, { cursor })).rejects.toMatchObject({
        name: 'DomainError',
        code: 'validation failed',
      })
    }
  })

  it('both queues are tenant-scoped', async () => {
    // The state is built HERE, on purpose. An empty answer for TENANT_B proves nothing unless TENANT_A
    // has something to leak at that very moment — and by this point in the file its conflicts queue can
    // be empty, which would let this case pass with the company filter deleted from the query.
    const runOne = await startedRun(service)
    const runTwo = await startedRun(service, SECOND_DRIVER)
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: uuidv7(),
      producer_id: PROD_A2,
      liters: 61,
    })
    await service.recordEntry(TENANT_A, SECOND_DRIVER, runTwo, {
      id: uuidv7(),
      producer_id: PROD_A2,
      liters: 62,
    })
    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runOne, { id: looseId, liters: 77 })

    // The tenant that owns them sees both...
    const mine = await queries.listConflicts(TENANT_A, {})
    expect(mine.items.map((item) => item.producer.id)).toContain(PROD_A2)
    expect(mine.pending_total).toBeGreaterThanOrEqual(1)
    expect(
      (await queries.listLooseEntries(TENANT_A, {})).items.map((row) => row.entry_id),
    ).toContain(looseId)

    // ...and the other sees nothing, which only means something because there IS something to see.
    const foreignConflicts = await queries.listConflicts(TENANT_B, {})
    const foreignLoose = await queries.listLooseEntries(TENANT_B, {})
    expect(foreignConflicts.items).toEqual([])
    expect(foreignLoose.items).toEqual([])
    // The badges are tenant-scoped too: a counter that leaked would show a backlog nobody can open.
    expect(foreignConflicts.pending_total).toBe(0)
    expect(foreignLoose.pending_total).toBe(0)
    expect(foreignLoose.pending_liters).toBe(0)
  })

  it('the conflicts queue pages by keyset and stops with a null cursor', async () => {
    // A SECOND open pair, so page 2 is actually taken. With one pair the cursor is never encoded and
    // `(collection_date, producer_id) < (?::date, ?::uuid)` never reaches postgres — a wrong cast or a
    // flipped tuple there is a 500 on every page 2, and neither typecheck nor a one-page suite sees it.
    // Both pairs share the day, so it is the producer half of the tuple that has to do the work.
    const late = await startedRun(service)
    await service.recordEntry(TENANT_A, DRIVER_USER, late, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 199,
    })

    const first = await queries.listConflicts(TENANT_A, { limit: 1 })
    expect(first.items).toHaveLength(1)
    expect(first.next_cursor).not.toBeNull()
    expect(first.pending_total).toBe(2)

    const second = await queries.listConflicts(TENANT_A, {
      limit: 1,
      cursor: first.next_cursor ?? undefined,
    })
    expect(second.items).toHaveLength(1)
    expect(second.items[0]?.producer.id).not.toBe(first.items[0]?.producer.id)
    // Every measurement still arrives on page 2 — the second read is keyed off the page, not the query.
    expect(second.items[0]?.measurements.length).toBeGreaterThanOrEqual(2)
    // The badge sizes the QUEUE, not what is left of it, so it does not shrink as the client walks.
    expect(second.pending_total).toBe(2)
    // Walking to the end must terminate, not hand out an endless last page.
    expect(second.next_cursor).toBeNull()

    const whole = await queries.listConflicts(TENANT_A, { limit: 200 })
    expect(whole.items.map((item) => item.producer.id).sort()).toEqual([PROD_A1, PROD_A2].sort())
    expect(whole.next_cursor).toBeNull()
  })

  it('a resolution closes EVERY current value, so a resolved pair does not re-open by itself', async () => {
    // Two measurements in ONE run: neither supersedes the other (`recordEntry` asks only the snapshot
    // and idempotency), so the run holds two CURRENT events while contributing a single PART. A
    // resolution that closed only the parts left the older one standing, and it stood as its run's part
    // again the instant the decision landed — resolution + leftover = 2 parts, and the pair re-opened
    // on tela 26 with nobody having touched it.
    const runOne = await startedRun(service)
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: uuidv7(),
      producer_id: PROD_A2,
      liters: 300,
    })
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: uuidv7(),
      producer_id: PROD_A2,
      liters: 310,
    })
    const runTwo = await startedRun(service, SECOND_DRIVER)
    await service.recordEntry(TENANT_A, SECOND_DRIVER, runTwo, {
      id: uuidv7(),
      producer_id: PROD_A2,
      liters: 290,
    })

    const open = await queries.listConflicts(TENANT_A, {})
    expect(open.items.map((item) => item.producer.id)).toContain(PROD_A2)

    await service.resolveConflict(TENANT_A, ADMIN_USER, {
      id: uuidv7(),
      producer_id: PROD_A2,
      collection_date: DAY,
      liters: 305,
    })

    // Out of the queue — and STAYING out is the half that regressed: the decision has to close every
    // current value, not just the one that spoke for each run.
    const after = await queries.listConflicts(TENANT_A, {})
    expect(after.items.some((item) => item.producer.id === PROD_A2)).toBe(false)
    // And the endpoint agrees with the queue that there is nothing left to decide.
    await expect(
      service.resolveConflict(TENANT_A, ADMIN_USER, {
        id: uuidv7(),
        producer_id: PROD_A2,
        collection_date: DAY,
        liters: 305,
      }),
    ).rejects.toMatchObject({
      name: 'DomainError',
      code: 'no conflict for this producer and date',
    })
  })

  /**
   * "Current" means NO EVENT OF THIS TENANT replaces me. The tenant half of that sentence is one line
   * of SQL written twice — `stillCurrent` in queries.ts and the same `not exists` inside
   * `currentValues` in the repository — and nothing exercised it, because no fixture in this repo ever
   * wrote a `collection_events` row for the other tenant. Deleting `replacement.company_id` from BOTH
   * left the whole suite green.
   *
   * It carries more weight than a filter usually would: NO foreign key in this schema is composite
   * with `company_id`, so postgres happily accepts a TENANT_B row naming TENANT_A's event ids. That
   * line is the only thing between another tenant and this dairy's open conflict.
   *
   * Last case of the file on purpose — it resolves (Ana, DAY), which the cases above read.
   */
  it('another tenant event can never close a conflict here, in the queue or at the endpoint', async () => {
    const open = await queries.listConflicts(TENANT_A, {})
    const pair = open.items.find((item) => item.producer.id === PROD_A1)
    const before = (pair?.measurements ?? []).map((measurement) => measurement.entry_id).sort()
    expect(before.length).toBeGreaterThanOrEqual(2)

    // TENANT_B appends an event of its OWN producer claiming to supersede every current value of
    // TENANT_A's open pair. Nothing at the database level refuses this write.
    await db.insert(collectionEvents).values({
      id: uuidv7(),
      companyId: TENANT_B,
      runId: null,
      producerId: PROD_OTHER,
      collectionDate: DAY,
      liters: 1,
      origin: 'admin',
      authorId: ADMIN_USER,
      supersedesIds: before,
      occurredAt: new Date(),
    })

    // The queue still shows every measurement — the foreign row replaced nothing.
    const after = await queries.listConflicts(TENANT_A, {})
    const stillOpen = after.items.find((item) => item.producer.id === PROD_A1)
    expect(
      (stillOpen?.measurements ?? []).map((measurement) => measurement.entry_id).sort(),
    ).toEqual(before)

    // And the write side agrees: `currentValues` carries the same filter, so the pair is still
    // resolvable. Without it the endpoint would answer `no conflict for this producer and date` for a
    // pair the ledger holds wide open, and the admin would have no way to close it.
    await expect(
      service.resolveConflict(TENANT_A, ADMIN_USER, {
        id: uuidv7(),
        producer_id: PROD_A1,
        collection_date: DAY,
        liters: 111,
      }),
    ).resolves.toEqual({ created: true })
  })
})
