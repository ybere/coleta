import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { v7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { runMigrations } from '../../db/migrate'
import { uuidv7 } from '../catalog/repository'
import { createCatalogService } from '../catalog/service'
import { companies, memberships, users } from '../identity/schema'
import { createRoutesService } from '../routes/service'
import { collectionEvents } from './schema'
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
const PROD_A2 = uuidv7() // in LOC_B
const PROD_B1 = uuidv7() // owned by TENANT_B: never linkable from TENANT_A

// The route every run starts from — composed of LOC_A + LOC_B, driven by DRIVER_USER.
const ROUTE_A = uuidv7()

/**
 * A conflict IS a (producer, date) pair, so the day is what isolates one case from another: every test
 * takes a day of its own and nothing it writes can be mistaken for another test's conflict.
 */
let days = 0
const nextDay = (): string => `2026-07-${String(++days).padStart(2, '0')}`

describe('collection service (admin ledger)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let service: ReturnType<typeof createCollectionService>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    service = createCollectionService(db)
    const routesService = createRoutesService(db)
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

  /** A fresh started run on the given day — no case cares about the run's id. */
  const startedRun = async (collectionDate: string, driverId = DRIVER_USER): Promise<string> => {
    const runId = uuidv7()
    await service.startRun(TENANT_A, driverId, {
      id: runId,
      route_id: ROUTE_A,
      collection_date: collectionDate,
    })
    return runId
  }

  /** Two independent measurements for the same (producer, date), from DIFFERENT runs. */
  const conflictingMeasurements = async (producerId: string, collectionDate: string) => {
    const runOne = await startedRun(collectionDate)
    const runTwo = await startedRun(collectionDate, SECOND_DRIVER)
    const first = uuidv7()
    const second = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: first,
      producer_id: producerId,
      liters: 245,
    })
    await service.recordEntry(TENANT_A, SECOND_DRIVER, runTwo, {
      id: second,
      producer_id: producerId,
      liters: 230,
    })
    return { first, second }
  }

  it('a correction appends an admin event that supersedes the entry — nothing is updated (#22)', async () => {
    const runId = await startedRun(nextDay())
    const entryId = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: entryId,
      producer_id: PROD_A1,
      liters: 100,
    })

    const correctionId = uuidv7()
    await service.correctEntry(TENANT_A, ADMIN_USER, entryId, { id: correctionId, liters: 90 })

    const [original] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, entryId))
    expect(original?.liters).toBe(100)
    const [correction] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, correctionId))
    expect(correction).toMatchObject({
      liters: 90,
      origin: 'admin',
      authorId: ADMIN_USER,
      runId,
      producerId: PROD_A1,
      supersedesIds: [entryId],
    })
  })

  it('"excluir" is a correction to zero — the row count grows, it never shrinks', async () => {
    const runId = await startedRun(nextDay())
    const entryId = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: entryId,
      producer_id: PROD_A2,
      liters: 100,
    })
    await service.correctEntry(TENANT_A, ADMIN_USER, entryId, { id: uuidv7(), liters: 0 })
    const rows = await db.select().from(collectionEvents).where(eq(collectionEvents.runId, runId))
    expect(rows).toHaveLength(2)
  })

  it('refuses to correct an entry that something already replaced', async () => {
    const runId = await startedRun(nextDay())
    const entryId = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: entryId,
      producer_id: PROD_A1,
      liters: 100,
    })
    await service.correctEntry(TENANT_A, ADMIN_USER, entryId, { id: uuidv7(), liters: 90 })
    await expectRefusal(
      service.correctEntry(TENANT_A, ADMIN_USER, entryId, { id: uuidv7(), liters: 80 }),
      'entry already superseded',
    )
  })

  it('refuses to correct a loose collection — that decision is a link or a discard (F10)', async () => {
    const runId = await startedRun(nextDay())
    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: looseId, liters: 120 })
    await expectRefusal(
      service.correctEntry(TENANT_A, ADMIN_USER, looseId, { id: uuidv7(), liters: 100 }),
      'entry is not a producer collection',
    )
  })

  it('resolving a conflict supersedes EVERY measurement of the pair with one admin event (F9)', async () => {
    const day = nextDay()
    const { first, second } = await conflictingMeasurements(PROD_A1, day)
    const resolutionId = uuidv7()
    await service.resolveConflict(TENANT_A, ADMIN_USER, {
      id: resolutionId,
      producer_id: PROD_A1,
      collection_date: day,
      liters: 240,
    })
    const [resolution] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, resolutionId))
    expect(resolution).toMatchObject({
      liters: 240,
      origin: 'admin',
      runId: null,
      producerId: PROD_A1,
    })
    expect([...(resolution?.supersedesIds ?? [])].sort()).toEqual([first, second].sort())
  })

  /**
   * The invariant this whole slice turns on. `projectRun` starts at the LAST event of the run and walks
   * successors, so a resolution hung off an already-superseded ancestor is never reached: the dairy's
   * decision would vanish from the projection with no error and no log.
   */
  it('a resolution supersedes the CURRENT event of a run, never the one a correction replaced', async () => {
    const day = nextDay()
    const runOne = await startedRun(day)
    const runTwo = await startedRun(day, SECOND_DRIVER)
    const original = uuidv7()
    const rival = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: original,
      producer_id: PROD_A1,
      liters: 245,
    })
    await service.recordEntry(TENANT_A, SECOND_DRIVER, runTwo, {
      id: rival,
      producer_id: PROD_A1,
      liters: 230,
    })
    const correction = uuidv7()
    await service.correctEntry(TENANT_A, ADMIN_USER, original, { id: correction, liters: 240 })

    const resolutionId = uuidv7()
    await service.resolveConflict(TENANT_A, ADMIN_USER, {
      id: resolutionId,
      producer_id: PROD_A1,
      collection_date: day,
      liters: 238,
    })
    const [resolution] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, resolutionId))
    expect([...(resolution?.supersedesIds ?? [])].sort()).toEqual([correction, rival].sort())
    expect(resolution?.supersedesIds).not.toContain(original)
  })

  /**
   * The same invariant, defended by the other half of the rule. The CLIENT mints the id, so a phone
   * that spent the morning offline can mint a correction whose uuidv7 sorts BEHIND the entry it
   * corrects — and "the greatest id of the run" would then land on the superseded original.
   */
  it('a correction minted with a stale clock still wins — superseded is superseded', async () => {
    const day = nextDay()
    const runOne = await startedRun(day)
    const runTwo = await startedRun(day, SECOND_DRIVER)
    const entryId = uuidv7()
    const rival = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: entryId,
      producer_id: PROD_A1,
      liters: 245,
    })
    await service.recordEntry(TENANT_A, SECOND_DRIVER, runTwo, {
      id: rival,
      producer_id: PROD_A1,
      liters: 230,
    })
    const staleCorrection = v7({ msecs: Date.now() - 86_400_000 })
    expect(staleCorrection < entryId).toBe(true)
    await service.correctEntry(TENANT_A, ADMIN_USER, entryId, {
      id: staleCorrection,
      liters: 240,
    })

    const resolutionId = uuidv7()
    await service.resolveConflict(TENANT_A, ADMIN_USER, {
      id: resolutionId,
      producer_id: PROD_A1,
      collection_date: day,
      liters: 238,
    })
    const [resolution] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, resolutionId))
    expect([...(resolution?.supersedesIds ?? [])].sort()).toEqual([staleCorrection, rival].sort())
  })

  it('inside a run the LAST measurement is the current one — the driver corrects by recording again', async () => {
    const day = nextDay()
    const runOne = await startedRun(day)
    const runTwo = await startedRun(day, SECOND_DRIVER)
    const firstTry = uuidv7()
    const secondTry = uuidv7()
    const rival = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: firstTry,
      producer_id: PROD_A2,
      liters: 300,
    })
    await service.recordEntry(TENANT_A, DRIVER_USER, runOne, {
      id: secondTry,
      producer_id: PROD_A2,
      liters: 250,
    })
    await service.recordEntry(TENANT_A, SECOND_DRIVER, runTwo, {
      id: rival,
      producer_id: PROD_A2,
      liters: 230,
    })

    const resolutionId = uuidv7()
    await service.resolveConflict(TENANT_A, ADMIN_USER, {
      id: resolutionId,
      producer_id: PROD_A2,
      collection_date: day,
      liters: 240,
    })
    const [resolution] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, resolutionId))
    expect([...(resolution?.supersedesIds ?? [])].sort()).toEqual([secondTry, rival].sort())
  })

  it('a chosen measurement carries ITS litres, not a number the client sent', async () => {
    const day = nextDay()
    const { first } = await conflictingMeasurements(PROD_A2, day)
    const resolutionId = uuidv7()
    await service.resolveConflict(TENANT_A, ADMIN_USER, {
      id: resolutionId,
      producer_id: PROD_A2,
      collection_date: day,
      source_entry_id: first,
    })
    const [resolution] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, resolutionId))
    expect(resolution?.liters).toBe(245)
  })

  it('refuses a resolution where there is no conflict', async () => {
    const day = nextDay()
    const runId = await startedRun(day)
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: uuidv7(),
      producer_id: PROD_A1,
      liters: 10,
    })
    await expectRefusal(
      service.resolveConflict(TENANT_A, ADMIN_USER, {
        id: uuidv7(),
        producer_id: PROD_A1,
        collection_date: day,
        liters: 10,
      }),
      'no conflict for this producer and date',
    )
  })

  it('refuses a source entry that is not one of the conflicting measurements', async () => {
    const day = nextDay()
    const runId = await startedRun(day)
    const outsider = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: outsider,
      producer_id: PROD_A2,
      liters: 10,
    })
    await conflictingMeasurements(PROD_A1, day)
    await expectRefusal(
      service.resolveConflict(TENANT_A, ADMIN_USER, {
        id: uuidv7(),
        producer_id: PROD_A1,
        collection_date: day,
        source_entry_id: outsider,
      }),
      'source entry is not part of this conflict',
    )
  })

  it('linking a loose collection attributes the SAME litres to a producer (F10/C6)', async () => {
    const runId = await startedRun(nextDay())
    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: looseId, liters: 120 })
    const linkId = uuidv7()
    await service.resolveLooseEntry(TENANT_A, ADMIN_USER, looseId, {
      id: linkId,
      action: 'link',
      producer_id: PROD_A1,
    })
    const [link] = await db.select().from(collectionEvents).where(eq(collectionEvents.id, linkId))
    expect(link).toMatchObject({
      liters: 120,
      producerId: PROD_A1,
      origin: 'admin',
      runId,
      supersedesIds: [looseId],
    })
  })

  it('discarding keeps the record and zeroes it — nothing is deleted (#22)', async () => {
    const runId = await startedRun(nextDay())
    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: looseId, liters: 60 })
    const discardId = uuidv7()
    await service.resolveLooseEntry(TENANT_A, ADMIN_USER, looseId, {
      id: discardId,
      action: 'discard',
    })
    const [discard] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, discardId))
    expect(discard).toMatchObject({ liters: 0, producerId: null, supersedesIds: [looseId] })
    const [original] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, looseId))
    expect(original?.liters).toBe(60)
  })

  it('refuses a loose decision on a normal entry, and a second decision on the same one', async () => {
    const runId = await startedRun(nextDay())
    const entryId = uuidv7()
    await service.recordEntry(TENANT_A, DRIVER_USER, runId, {
      id: entryId,
      producer_id: PROD_A1,
      liters: 10,
    })
    await expectRefusal(
      service.resolveLooseEntry(TENANT_A, ADMIN_USER, entryId, { id: uuidv7(), action: 'discard' }),
      'entry is not a loose collection',
    )

    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: looseId, liters: 60 })
    await service.resolveLooseEntry(TENANT_A, ADMIN_USER, looseId, {
      id: uuidv7(),
      action: 'discard',
    })
    await expectRefusal(
      service.resolveLooseEntry(TENANT_A, ADMIN_USER, looseId, { id: uuidv7(), action: 'discard' }),
      'entry already superseded',
    )
  })

  it('linking to a producer of another tenant is refused', async () => {
    const runId = await startedRun(nextDay())
    const looseId = uuidv7()
    await service.recordLooseEntry(TENANT_A, DRIVER_USER, runId, { id: looseId, liters: 60 })
    await expectRefusal(
      service.resolveLooseEntry(TENANT_A, ADMIN_USER, looseId, {
        id: uuidv7(),
        action: 'link',
        producer_id: PROD_B1,
      }),
      'producer not found',
    )
  })
})
