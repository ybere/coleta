import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { eq } from 'drizzle-orm'
import type postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { localities, producers } from '../src/modules/catalog/schema'
import { collectionEvents, runSnapshotProducers, runs } from '../src/modules/collection/schema'
import { companies, memberships, users } from '../src/modules/identity/schema'
import { routes } from '../src/modules/routes/schema'
import { databaseConfigOf } from './support/database-config'

const TENANT = '01890000-0000-7000-8000-0000000000c1'
const DRIVER = '01890000-0000-7000-8000-0000000000c2'
const LOCALITY = '01890000-0000-7000-8000-0000000000c3'
const PRODUCER = '01890000-0000-7000-8000-0000000000c4'
const ROUTE = '01890000-0000-7000-8000-0000000000c5'
const RUN_A = '01890000-0000-7000-8000-0000000000c6'
const RUN_B = '01890000-0000-7000-8000-0000000000c7'

describe('collection schema', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof createDb>['db']

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    const handle = createDb(database)
    sql = handle.sql
    db = handle.db

    await db.insert(companies).values({ id: TENANT, name: 'Test Dairy' })
    await db.insert(users).values({
      id: DRIVER,
      name: 'Driver One',
      phoneCountryCode: '55',
      phoneNumber: '11900000009',
    })
    await db.insert(memberships).values({
      id: '01890000-0000-7000-8000-0000000000c8',
      userId: DRIVER,
      companyId: TENANT,
      roles: ['driver'],
      active: true,
    })
    await db.insert(localities).values({ id: LOCALITY, companyId: TENANT, name: 'Pe de Serra' })
    await db
      .insert(producers)
      .values({ id: PRODUCER, companyId: TENANT, name: 'Jose', localityId: LOCALITY })
    await db.insert(routes).values({
      id: ROUTE,
      companyId: TENANT,
      name: 'Rota Sul',
      weekday: 'tuesday',
      driverId: DRIVER,
    })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  const run = (id: string) => ({
    id,
    companyId: TENANT,
    routeId: ROUTE,
    driverId: DRIVER,
    collectionDate: '2026-07-24',
  })

  it('accepts a SECOND run for the same route, date and driver — the tuple is descriptive (C7)', async () => {
    await db.insert(runs).values(run(RUN_A))
    await expect(db.insert(runs).values(run(RUN_B))).resolves.not.toThrow()
  })

  it('a run starts in progress, undelivered and unfinalized', async () => {
    const [row] = await db.select().from(runs).where(eq(runs.id, RUN_A))
    expect(row?.status).toBe('in_progress')
    expect(row?.finalizedAt).toBeNull()
    expect(row?.deliveredAt).toBeNull()
    expect(row?.collectionDate).toBe('2026-07-24')
  })

  it('the snapshot freezes one row per producer of the run', async () => {
    await db.insert(runSnapshotProducers).values({
      runId: RUN_A,
      producerId: PRODUCER,
      producerName: 'Jose',
      localityId: LOCALITY,
      localityName: 'Pe de Serra',
    })
    await expect(
      db.insert(runSnapshotProducers).values({
        runId: RUN_A,
        producerId: PRODUCER,
        producerName: 'Jose',
        localityId: LOCALITY,
        localityName: 'Pe de Serra',
      }),
    ).rejects.toThrow()
  })

  it('an event may carry no run (an admin resolution) and no producer (a loose collection)', async () => {
    await expect(
      db.insert(collectionEvents).values({
        id: '01890000-0000-7000-8000-0000000000d1',
        companyId: TENANT,
        runId: null,
        producerId: PRODUCER,
        collectionDate: '2026-07-24',
        liters: 240,
        origin: 'admin',
        authorId: DRIVER,
        supersedesIds: ['01890000-0000-7000-8000-0000000000d0'],
        occurredAt: new Date(),
      }),
    ).resolves.not.toThrow()

    await expect(
      db.insert(collectionEvents).values({
        id: '01890000-0000-7000-8000-0000000000d2',
        companyId: TENANT,
        runId: RUN_A,
        producerId: null,
        collectionDate: '2026-07-24',
        liters: 120,
        origin: 'driver',
        authorId: DRIVER,
        occurredAt: new Date(),
      }),
    ).resolves.not.toThrow()
  })

  /**
   * ZERO is the measurement this domain is built around (F3): "coletado · 0 L" is a real visit, and a
   * correction to 0 IS the delete (#22). A `check` mistakenly written `liters > 0` instead of `>= 0`
   * passes every other case in this file — only -1 is ever inserted — and would refuse both.
   */
  it('accepts ZERO litres — a visit with no milk is a measurement, not an absence (F3)', async () => {
    await expect(
      db.insert(collectionEvents).values({
        id: '01890000-0000-7000-8000-0000000000d4',
        companyId: TENANT,
        runId: RUN_A,
        producerId: PRODUCER,
        collectionDate: '2026-07-24',
        liters: 0,
        origin: 'admin',
        authorId: DRIVER,
        occurredAt: new Date(),
      }),
    ).resolves.not.toThrow()
    const [row] = await db
      .select()
      .from(collectionEvents)
      .where(eq(collectionEvents.id, '01890000-0000-7000-8000-0000000000d4'))
    expect(row?.liters).toBe(0)
  })

  it('refuses negative litres at the database, not only in the schema', async () => {
    await expect(
      db.insert(collectionEvents).values({
        id: '01890000-0000-7000-8000-0000000000d3',
        companyId: TENANT,
        runId: RUN_A,
        producerId: PRODUCER,
        collectionDate: '2026-07-24',
        liters: -1,
        origin: 'driver',
        authorId: DRIVER,
        occurredAt: new Date(),
      }),
    ).rejects.toThrow()
  })
})
