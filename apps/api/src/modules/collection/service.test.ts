import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { runMigrations } from '../../db/migrate'
import { uuidv7 } from '../catalog/repository'
import { createCatalogService } from '../catalog/service'
import { companies, memberships, users } from '../identity/schema'
import { createRoutesService } from '../routes/service'
import { collectionEvents, runSnapshotProducers, runs } from './schema'
import { createCollectionService } from './service'

/** Asserts that a write refused with the given problem code. Refusals are exceptions now (ADR-0008). */
const expectRefusal = async (action: Promise<unknown>, code: string) => {
  await expect(action).rejects.toMatchObject({ name: 'DomainError', code })
}

// Two isolated tenants. Generated once so every test shares the same owners.
const TENANT_A = uuidv7()
const TENANT_B = uuidv7()

// Users seeded in beforeAll. The drivers hold active driver memberships in TENANT_A.
const DRIVER_USER = uuidv7()
const SECOND_DRIVER = uuidv7() // the colleague who takes a route over
const ADMIN_USER = uuidv7()

// Catalog seeded through the catalog service so the genesis versions exist like production rows.
const LOC_A = uuidv7()
const LOC_B = uuidv7()
const LOC_TENANT_B = uuidv7()
const PROD_A1 = uuidv7() // in LOC_A
const PROD_A2 = uuidv7() // in LOC_B — so dropping LOC_B changes what a NEW run would resolve
const PROD_B1 = uuidv7() // owned by TENANT_B: never in a TENANT_A snapshot

// The route every run starts from — composed of LOC_A + LOC_B, driven by DRIVER_USER.
const ROUTE_A = uuidv7()

describe('collection service (run lifecycle and driver ledger)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let service: ReturnType<typeof createCollectionService>
  let routesService: ReturnType<typeof createRoutesService>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    service = createCollectionService(db)
    routesService = createRoutesService(db)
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

    await catalog.createLocality(TENANT_B, { id: LOC_TENANT_B, name: 'Loc B/Tenant B' })
    await catalog.createProducer(TENANT_B, {
      id: PROD_B1,
      name: 'Foreign',
      locality_id: LOC_TENANT_B,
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
      collection_date: '2026-07-24',
    })
    return runId
  }

  it('a run freezes the roster as it stands at start (§3.6)', async () => {
    const runId = await startedRun()
    const snapshot = await db
      .select()
      .from(runSnapshotProducers)
      .where(eq(runSnapshotProducers.runId, runId))
    expect(snapshot.map((row) => row.producerId).sort()).toEqual([PROD_A1, PROD_A2].sort())
    expect(snapshot.every((row) => row.producerName.length > 0)).toBe(true)
    expect(snapshot.every((row) => row.localityName.length > 0)).toBe(true)
  })

  it('recomposing the route afterwards does NOT rewrite a frozen snapshot', async () => {
    const runId = await startedRun()
    await routesService.setLocalities(TENANT_A, ROUTE_A, { locality_ids: [LOC_A] })
    const snapshot = await db
      .select()
      .from(runSnapshotProducers)
      .where(eq(runSnapshotProducers.runId, runId))
    expect(snapshot).toHaveLength(2)
    // Put the route back so the following cases see the full roster.
    await routesService.setLocalities(TENANT_A, ROUTE_A, { locality_ids: [LOC_A, LOC_B] })
  })

  it('a replayed start answers created:false and freezes nothing twice (ADR-0008)', async () => {
    const cmd = { id: uuidv7(), route_id: ROUTE_A, collection_date: '2026-07-24' }
    expect(await service.startRun(TENANT_A, DRIVER_USER, cmd)).toEqual({ created: true })
    expect(await service.startRun(TENANT_A, DRIVER_USER, cmd)).toEqual({ created: false })
    const snapshot = await db
      .select()
      .from(runSnapshotProducers)
      .where(eq(runSnapshotProducers.runId, cmd.id))
    expect(snapshot).toHaveLength(2)
  })

  it('refuses to start on a route of another tenant', async () => {
    await expectRefusal(
      service.startRun(TENANT_B, DRIVER_USER, {
        id: uuidv7(),
        route_id: ROUTE_A,
        collection_date: '2026-07-24',
      }),
      'route not found',
    )
  })

  it('a colleague may take the route over — the driver is the caller, not the route (C7)', async () => {
    const runId = await startedRun(SECOND_DRIVER)
    const [row] = await db.select().from(runs).where(eq(runs.id, runId))
    expect(row?.driverId).toBe(SECOND_DRIVER)
    expect(row?.routeId).toBe(ROUTE_A)
  })

  it('records whole litres, stamps origin=driver and the author from the caller', async () => {
    const runId = await startedRun()
    const entryId = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: entryId,
      producer_id: PROD_A1,
      liters: 0,
    })
    const [row] = await db.select().from(collectionEvents).where(eq(collectionEvents.id, entryId))
    expect(row).toMatchObject({
      runId,
      producerId: PROD_A1,
      liters: 0,
      origin: 'driver',
      authorId: DRIVER_USER,
      collectionDate: '2026-07-24',
      lateEntry: false,
      supersedesIds: [],
    })
  })

  it('refuses a producer the snapshot does not carry — that case is a loose collection (F4)', async () => {
    const runId = await startedRun()
    await expectRefusal(
      service.recordEntry(TENANT_A, DRIVER_USER, runId, {
        id: uuidv7(),
        producer_id: PROD_B1,
        liters: 10,
      }),
      'producer not in run snapshot',
    )
  })

  it('a replayed entry is a no-op, not a second measurement', async () => {
    const runId = await startedRun()
    const cmd = { id: uuidv7(), producer_id: PROD_A1, liters: 40 }
    expect(await service.recordEntry(TENANT_A, DRIVER_USER, runId, cmd)).toEqual({ created: true })
    expect(await service.recordEntry(TENANT_A, DRIVER_USER, runId, cmd)).toEqual({ created: false })
  })

  /**
   * The idempotency probe asks "does this tenant already have an event with this id" and stops there,
   * so replaying an entry against a DIFFERENT run answered `created: false` and wrote NOTHING — a
   * measurement lost with no signal at all, on the one screen that would have shown it. Unreachable
   * from the admin web today; the offline outbox, which retries a batch it may re-address, makes
   * replay the ordinary case. The id is the resource, so it belongs to exactly one run.
   */
  it('replaying an entry id against ANOTHER run is refused, never a silent no-op', async () => {
    const runId = await startedRun()
    const otherRun = await startedRun(SECOND_DRIVER)
    const cmd = { id: uuidv7(), producer_id: PROD_A1, liters: 77 }
    expect(await service.recordEntry(TENANT_A, DRIVER_USER, runId, cmd)).toEqual({ created: true })

    await expectRefusal(
      service.recordEntry(TENANT_A, SECOND_DRIVER, otherRun, cmd),
      'entry belongs to another run',
    )
    // The original is untouched and the second run got nothing: the refusal is the whole point —
    // answering `created: false` here would drop 77 litres and report success.
    const rows = await db.select().from(collectionEvents).where(eq(collectionEvents.id, cmd.id))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ runId, liters: 77 })
  })

  it('replaying a loose collection id against ANOTHER run is refused too', async () => {
    const runId = await startedRun()
    const otherRun = await startedRun()
    const cmd = { id: uuidv7(), liters: 33 }
    expect(await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, cmd)).toEqual({
      created: true,
    })
    await expectRefusal(
      service.recordLooseEntry(TENANT_A, DRIVER_USER, otherRun, cmd),
      'entry belongs to another run',
    )
    const rows = await db.select().from(collectionEvents).where(eq(collectionEvents.id, cmd.id))
    expect(rows).toHaveLength(1)
    expect(rows[0]?.runId).toBe(runId)
  })

  it('an entry against a finalized run is ACCEPTED and flagged, never lost (F6)', async () => {
    const runId = await startedRun()
    await service.finalizeRun(TENANT_A, runId)
    const entryId = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: entryId,
      producer_id: PROD_A1,
      liters: 55,
    })
    const [row] = await db.select().from(collectionEvents).where(eq(collectionEvents.id, entryId))
    expect(row?.lateEntry).toBe(true)
  })

  it('a loose collection carries no producer and keeps its note and geo (C6)', async () => {
    const runId = await startedRun()
    const entryId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, {
      id: entryId,
      liters: 120,
      note: 'Sitio do Joao, vizinho do Ze',
      locality_id: LOC_A,
      lat: -7.1,
      lng: -34.8,
    })
    const [row] = await db.select().from(collectionEvents).where(eq(collectionEvents.id, entryId))
    expect(row).toMatchObject({
      producerId: null,
      liters: 120,
      localityId: LOC_A,
      origin: 'driver',
      note: 'Sitio do Joao, vizinho do Ze',
    })
  })

  it('finalisation is idempotent and reopening puts the run back in progress (#21)', async () => {
    const runId = await startedRun()
    await service.finalizeRun(TENANT_A, runId)
    await service.finalizeRun(TENANT_A, runId)
    let [row] = await db.select().from(runs).where(eq(runs.id, runId))
    expect(row?.status).toBe('finalized')
    expect(row?.finalizedAt).not.toBeNull()

    await service.reopenRun(TENANT_A, runId)
    ;[row] = await db.select().from(runs).where(eq(runs.id, runId))
    expect(row?.status).toBe('in_progress')
    expect(row?.reopenedAt).not.toBeNull()
    // The fact that it WAS closed is history, and the panel needs it to say "reaberta".
    expect(row?.finalizedAt).not.toBeNull()
  })

  it('the delivery is a value the caller sets, both ways (F14)', async () => {
    const runId = await startedRun()
    await service.setDelivery(TENANT_A, runId, { delivered: true })
    let [row] = await db.select().from(runs).where(eq(runs.id, runId))
    expect(row?.deliveredAt).not.toBeNull()
    await service.setDelivery(TENANT_A, runId, { delivered: false })
    ;[row] = await db.select().from(runs).where(eq(runs.id, runId))
    expect(row?.deliveredAt).toBeNull()
  })

  it('every run write is tenant-scoped', async () => {
    const runId = await startedRun()
    await expectRefusal(service.finalizeRun(TENANT_B, runId), 'run not found')
    await expectRefusal(
      service.recordEntry(TENANT_B, DRIVER_USER, runId, {
        id: uuidv7(),
        producer_id: PROD_A1,
        liters: 1,
      }),
      'run not found',
    )
  })
})
