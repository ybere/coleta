import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { asc, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { runMigrations } from '../../db/migrate'
import { uuidv7 } from '../catalog/repository'
import { createCatalogService } from '../catalog/service'
import { companies, memberships, users } from '../identity/schema'
import { routeQualityTests, routes, routeVersions } from './schema'
import { createRoutesService } from './service'

// Two isolated tenants. Generated once so every test shares the same owners.
const TENANT_A = uuidv7()
const TENANT_B = uuidv7()

// Users seeded in beforeAll. Their memberships decide who is a valid (active) driver in TENANT_A.
const DRIVER_USER = uuidv7() // active driver membership in TENANT_A
const SECOND_DRIVER = uuidv7() // a second active driver — the substitute cases
const OTHER_USER = uuidv7() // admin-only membership: a member who is NOT a driver

// Localities seeded via the catalog service so their genesis versions exist like production rows.
const LOC_A = uuidv7()
const LOC_B = uuidv7()
const LOC_OFF = uuidv7() // created then archived — inactive, must be rejected by create/compose
const LOC_B_TENANT_B = uuidv7() // owned by TENANT_B — must be invisible to TENANT_A commands

describe('routes service (#26 composition versioning, transactional)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let service: ReturnType<typeof createRoutesService>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    service = createRoutesService(db)
    const catalog = createCatalogService(db)

    // Seed the two tenants that own routes/catalog rows so company_id satisfies its FK.
    await db.insert(companies).values({ id: TENANT_A, name: 'Test Dairy' })
    await db.insert(companies).values({ id: TENANT_B, name: 'Other Dairy' })

    // Users are global; memberships bind them to a tenant with roles.
    await db.insert(users).values([
      { id: DRIVER_USER, name: 'Driver One', phoneCountryCode: '55', phoneNumber: '11900000001' },
      { id: SECOND_DRIVER, name: 'Driver Two', phoneCountryCode: '55', phoneNumber: '11900000002' },
      { id: OTHER_USER, name: 'Admin Only', phoneCountryCode: '55', phoneNumber: '11900000003' },
    ])
    await db.insert(memberships).values([
      { id: uuidv7(), userId: DRIVER_USER, companyId: TENANT_A, roles: ['driver'], active: true },
      { id: uuidv7(), userId: SECOND_DRIVER, companyId: TENANT_A, roles: ['driver'], active: true },
      { id: uuidv7(), userId: OTHER_USER, companyId: TENANT_A, roles: ['admin'], active: true },
    ])

    // Two active localities in TENANT_A, one archived (LOC_OFF), one owned by TENANT_B.
    await catalog.createLocality(TENANT_A, { id: LOC_A, name: 'Loc A' })
    await catalog.createLocality(TENANT_A, { id: LOC_B, name: 'Loc B' })
    await catalog.createLocality(TENANT_A, { id: LOC_OFF, name: 'Loc Off' })
    await catalog.setLocalityActive(TENANT_A, { id: uuidv7(), locality_id: LOC_OFF, active: false })
    await catalog.createLocality(TENANT_B, { id: LOC_B_TENANT_B, name: 'Loc B/Tenant B' })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  const versionsOf = (routeId: string) =>
    db
      .select()
      .from(routeVersions)
      .where(eq(routeVersions.routeId, routeId))
      .orderBy(asc(routeVersions.versionNo))

  const testsOf = (routeId: string) =>
    db.select().from(routeQualityTests).where(eq(routeQualityTests.routeId, routeId))

  const routeById = async (id: string) => {
    const rows = await db.select().from(routes).where(eq(routes.id, id))
    return rows[0]
  }

  /** Minimal valid create payload; every field overridable per test. */
  const createCmd = (over: Partial<Parameters<typeof service.createRoute>[1]> = {}) => ({
    id: uuidv7(),
    name: 'Rota Sul',
    weekday: 'tuesday' as const,
    driver_id: DRIVER_USER,
    locality_ids: [LOC_A, LOC_B],
    quality: {
      tests: [{ type: 'temperature' as const, enabled: true, evidence: 'photo' as const }],
    },
    ...over,
  })

  it('createRoute inserts the model, its init version and the quality set', async () => {
    const id = uuidv7()
    const result = await service.createRoute(TENANT_A, {
      id,
      name: 'Rota Sul',
      weekday: 'tuesday',
      driver_id: DRIVER_USER,
      locality_ids: [LOC_A, LOC_B],
      quality: { tests: [{ type: 'temperature', enabled: true, evidence: 'photo' }] },
    })
    expect(result).toEqual({ status: 'accepted', id })

    const versions = await versionsOf(id)
    expect(versions).toHaveLength(1)
    expect(versions[0]).toMatchObject({ versionNo: 1, reason: 'init', localityIds: [LOC_A, LOC_B] })

    const route = await routeById(id)
    expect(route?.currentVersionId).toBe(versions[0]?.id)
    expect(route?.driverId).toBe(DRIVER_USER)
    expect(await testsOf(id)).toHaveLength(1)
  })

  it('createRoute replayed → duplicate, no extra version', async () => {
    const cmd = createCmd()
    const first = await service.createRoute(TENANT_A, cmd)
    expect(first).toEqual({ status: 'accepted', id: cmd.id })

    const dup = await service.createRoute(TENANT_A, cmd)
    expect(dup).toEqual({ status: 'duplicate', id: cmd.id })
    expect(await versionsOf(cmd.id)).toHaveLength(1)
  })

  it('createRoute with an unknown locality → rejected', async () => {
    const cmd = createCmd({ locality_ids: [LOC_A, uuidv7()] })
    const result = await service.createRoute(TENANT_A, cmd)
    expect(result).toEqual({
      status: 'rejected',
      id: cmd.id,
      reason: 'unknown or inactive locality',
    })
    expect(await routeById(cmd.id)).toBeUndefined()
  })

  it('createRoute with an inactive locality (LOC_OFF) → rejected', async () => {
    const cmd = createCmd({ locality_ids: [LOC_A, LOC_OFF] })
    const result = await service.createRoute(TENANT_A, cmd)
    expect(result).toEqual({
      status: 'rejected',
      id: cmd.id,
      reason: 'unknown or inactive locality',
    })
    expect(await routeById(cmd.id)).toBeUndefined()
  })

  it('createRoute with a locality owned by TENANT_B → rejected', async () => {
    const cmd = createCmd({ locality_ids: [LOC_A, LOC_B_TENANT_B] })
    const result = await service.createRoute(TENANT_A, cmd)
    expect(result).toEqual({
      status: 'rejected',
      id: cmd.id,
      reason: 'unknown or inactive locality',
    })
    expect(await routeById(cmd.id)).toBeUndefined()
  })

  it('createRoute with a driver that has no active driver membership → rejected', async () => {
    const cmd = createCmd({ driver_id: OTHER_USER })
    const result = await service.createRoute(TENANT_A, cmd)
    expect(result).toEqual({ status: 'rejected', id: cmd.id, reason: 'driver not found' })
    expect(await routeById(cmd.id)).toBeUndefined()
  })

  it('createRoute with a substitute that is not a driver → rejected', async () => {
    const cmd = createCmd({ substitute_driver_id: OTHER_USER })
    const result = await service.createRoute(TENANT_A, cmd)
    expect(result).toEqual({ status: 'rejected', id: cmd.id, reason: 'driver not found' })
    expect(await routeById(cmd.id)).toBeUndefined()
  })

  it('describeRoute patches only the sent fields and never versions', async () => {
    const cmd = createCmd({ weekday: 'monday' })
    await service.createRoute(TENANT_A, cmd)

    const result = await service.describeRoute(TENANT_A, { id: cmd.id, name: 'Rota Renomeada' })
    expect(result).toEqual({ status: 'accepted', id: cmd.id })

    const route = await routeById(cmd.id)
    expect(route?.name).toBe('Rota Renomeada')
    expect(route?.weekday).toBe('monday')
    expect(route?.driverId).toBe(DRIVER_USER)
    expect(await versionsOf(cmd.id)).toHaveLength(1)
  })

  it('describeRoute clears the substitute with an explicit null', async () => {
    const cmd = createCmd({ substitute_driver_id: SECOND_DRIVER })
    await service.createRoute(TENANT_A, cmd)
    expect((await routeById(cmd.id))?.substituteDriverId).toBe(SECOND_DRIVER)

    const result = await service.describeRoute(TENANT_A, { id: cmd.id, substitute_driver_id: null })
    expect(result).toEqual({ status: 'accepted', id: cmd.id })
    expect((await routeById(cmd.id))?.substituteDriverId).toBeNull()
  })

  it('describeRoute on an unknown route → rejected', async () => {
    const id = uuidv7()
    const result = await service.describeRoute(TENANT_A, { id, name: 'ghost' })
    expect(result).toEqual({ status: 'rejected', id, reason: 'route not found' })
  })

  it('composeLocalities with a changed target set → new version (reason compose) with added kept in order', async () => {
    const cmd = createCmd({ locality_ids: [LOC_A] })
    await service.createRoute(TENANT_A, cmd)
    expect(await versionsOf(cmd.id)).toHaveLength(1)

    const composeId = uuidv7()
    const result = await service.composeLocalities(TENANT_A, {
      id: composeId,
      route_id: cmd.id,
      locality_ids: [LOC_A, LOC_B],
    })
    expect(result).toEqual({ status: 'accepted', id: composeId })

    const versions = await versionsOf(cmd.id)
    expect(versions).toHaveLength(2)
    expect(versions[1]).toMatchObject({
      versionNo: 2,
      reason: 'compose',
      localityIds: [LOC_A, LOC_B],
    })
    expect((await routeById(cmd.id))?.currentVersionId).toBe(versions[1]?.id)
  })

  it('composeLocalities with the same target (reordered) → accepted, NO new version', async () => {
    const cmd = createCmd({ locality_ids: [LOC_A, LOC_B] })
    await service.createRoute(TENANT_A, cmd)

    const composeId = uuidv7()
    const result = await service.composeLocalities(TENANT_A, {
      id: composeId,
      route_id: cmd.id,
      locality_ids: [LOC_B, LOC_A],
    })
    expect(result).toEqual({ status: 'accepted', id: composeId })
    expect(await versionsOf(cmd.id)).toHaveLength(1)
  })

  it('composeLocalities with an unknown/inactive/foreign locality → rejected', async () => {
    const cmd = createCmd({ locality_ids: [LOC_A] })
    await service.createRoute(TENANT_A, cmd)

    for (const bad of [uuidv7(), LOC_OFF, LOC_B_TENANT_B]) {
      const composeId = uuidv7()
      const result = await service.composeLocalities(TENANT_A, {
        id: composeId,
        route_id: cmd.id,
        locality_ids: [LOC_A, bad],
      })
      expect(result).toEqual({
        status: 'rejected',
        id: composeId,
        reason: 'unknown or inactive locality',
      })
    }
    expect(await versionsOf(cmd.id)).toHaveLength(1)
  })

  it('configureQuality replaces the whole set and never versions', async () => {
    const cmd = createCmd()
    await service.createRoute(TENANT_A, cmd)
    expect(await testsOf(cmd.id)).toHaveLength(1)

    const configureId = uuidv7()
    const result = await service.configureQuality(TENANT_A, {
      id: configureId,
      route_id: cmd.id,
      tests: [
        { type: 'temperature', enabled: false, evidence: 'none' },
        { type: 'ph', enabled: true, evidence: 'video' },
      ],
    })
    expect(result).toEqual({ status: 'accepted', id: configureId })

    const rows = await testsOf(cmd.id)
    expect(rows).toHaveLength(2)
    expect(rows.find((r) => r.type === 'temperature')).toMatchObject({
      enabled: false,
      evidence: 'none',
    })
    expect(rows.find((r) => r.type === 'ph')).toMatchObject({ enabled: true, evidence: 'video' })
    expect(await versionsOf(cmd.id)).toHaveLength(1)
  })

  it('configureQuality on an unknown route → rejected', async () => {
    const id = uuidv7()
    const result = await service.configureQuality(TENANT_A, {
      id,
      route_id: uuidv7(),
      tests: [{ type: 'ph', enabled: true, evidence: 'photo' }],
    })
    expect(result).toEqual({ status: 'rejected', id, reason: 'route not found' })
  })

  it('tenant isolation: TENANT_B cannot describe or compose TENANT_A route', async () => {
    const cmd = createCmd({ locality_ids: [LOC_A] })
    await service.createRoute(TENANT_A, cmd)

    const describeId = cmd.id
    const describe = await service.describeRoute(TENANT_B, { id: describeId, name: 'hacked' })
    expect(describe).toEqual({ status: 'rejected', id: describeId, reason: 'route not found' })
    expect((await routeById(cmd.id))?.name).toBe('Rota Sul')

    const composeId = uuidv7()
    const compose = await service.composeLocalities(TENANT_B, {
      id: composeId,
      route_id: cmd.id,
      locality_ids: [LOC_A, LOC_B],
    })
    expect(compose).toEqual({ status: 'rejected', id: composeId, reason: 'route not found' })
    expect(await versionsOf(cmd.id)).toHaveLength(1)
  })
})
