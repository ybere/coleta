import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runMigrations } from '../src/db/migrate'
import { companies, users } from '../src/modules/identity/schema'
import { routeQualityTests, routes, routeVersions } from '../src/modules/routes/schema'
import { databaseConfigOf } from './support/database-config'

// Valid UUIDv7 literals (version nibble 7, variant 8-b).
const COMPANY = '01890000-0000-7000-8000-000000000001'
const DRIVER = '01890000-0000-7000-8000-000000000002'
const ROUTE = '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5b01'
const VERSION = '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5b02'

describe('routes schema', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    // Seed the tenant that owns the routes below, and the user the driver_id FK points at.
    await db.insert(companies).values({ id: COMPANY, name: 'Test Dairy' })
    await db.insert(users).values({
      id: DRIVER,
      name: 'Ana',
      phoneCountryCode: '+55',
      phoneNumber: '11987654321',
    })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  it('round-trips a route → version → quality tests respecting FKs', async () => {
    await db.insert(routes).values({
      id: ROUTE,
      companyId: COMPANY,
      name: 'Segunda Norte',
      weekday: 'monday',
      driverId: DRIVER,
    })
    await db
      .insert(routeVersions)
      .values({ id: VERSION, routeId: ROUTE, versionNo: 1, localityIds: [], reason: 'init' })
    await db.update(routes).set({ currentVersionId: VERSION }).where(eq(routes.id, ROUTE))
    await db.insert(routeQualityTests).values([
      { routeId: ROUTE, type: 'temperature', enabled: true, evidence: 'photo' },
      { routeId: ROUTE, type: 'alizarol', enabled: false, evidence: 'none' },
    ])

    const routeRows = await db.select().from(routes).where(eq(routes.id, ROUTE))
    expect(routeRows).toHaveLength(1)
    expect(routeRows[0]?.currentVersionId).toBe(VERSION)

    const versionRows = await db
      .select()
      .from(routeVersions)
      .where(eq(routeVersions.routeId, ROUTE))
    expect(versionRows).toHaveLength(1)
    expect(versionRows[0]?.reason).toBe('init')

    const testRows = await db
      .select()
      .from(routeQualityTests)
      .where(eq(routeQualityTests.routeId, ROUTE))
    expect(testRows).toHaveLength(2)
  })

  it('rejects a version referencing a non-existent route (FK enforced)', async () => {
    await expect(
      db.insert(routeVersions).values({
        id: '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5b03',
        routeId: '018f3e2a-7c3a-7b4e-89ab-0000000000ff',
        versionNo: 1,
        localityIds: [],
        reason: 'init',
      }),
    ).rejects.toThrow()
  })

  it('rejects a duplicate (route_id, version_no) — append-only invariant', async () => {
    // ROUTE already has version_no 1 (from the round-trip test). A second row with the same
    // (route_id, version_no) must violate the unique constraint, not silently duplicate.
    const duplicate = db.insert(routeVersions).values({
      id: '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5b04',
      routeId: ROUTE,
      versionNo: 1,
      localityIds: [],
      reason: 'compose',
    })

    // Drizzle wraps driver errors in a DrizzleQueryError; assert on the Postgres error underneath.
    // 23505 is unique_violation, and the constraint name proves it is *our* index.
    const error = await duplicate.then(
      () => null,
      (e: { cause?: { code?: string; constraint_name?: string } }) => e,
    )
    expect(error?.cause).toMatchObject({
      code: '23505',
      constraint_name: 'route_versions_route_id_version_no_uq',
    })
  })

  it('rejects a duplicate (route_id, type) quality test row', async () => {
    // ROUTE already has a 'temperature' quality test (from the round-trip test). A second row with
    // the same (route_id, type) must violate the composite primary key.
    const duplicate = db
      .insert(routeQualityTests)
      .values({ routeId: ROUTE, type: 'temperature', enabled: false, evidence: 'video' })

    const error = await duplicate.then(
      () => null,
      (e: { cause?: { code?: string } }) => e,
    )
    expect(error?.cause).toMatchObject({ code: '23505' })
  })
})
