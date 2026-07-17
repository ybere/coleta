import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { runMigrations } from '../../db/migrate'
import { uuidv7 } from '../catalog/repository'
import { createCatalogService } from '../catalog/service'
import { companies, memberships, users } from '../identity/schema'
import { routesQueries } from './queries'
import { createRoutesService } from './service'

// TENANT_A hosts the editor/model/changelog/roster fixtures; TENANT_B exists to prove foreign
// routes read as null; TENANT_LIST holds EXACTLY three routes so `active_total` is deterministic.
const TENANT_A = uuidv7()
const TENANT_B = uuidv7()
const TENANT_LIST = uuidv7()

const DRIVER_USER = uuidv7() // 'Driver One' — active driver in every tenant used
const SECOND_DRIVER = uuidv7() // 'Driver Two' — the substitute cases
const OTHER_USER = uuidv7() // admin-only membership: must NOT appear in available_drivers

// TENANT_A catalog: two active localities (LOC_A carries 2 active + 1 inactive producers), one archived.
const LOC_A = uuidv7()
const LOC_B = uuidv7()
const LOC_OFF = uuidv7()
const PROD_A1 = uuidv7()
const PROD_A2 = uuidv7()
const PROD_A_OFF = uuidv7()

// TENANT_B fixture: one locality and one route TENANT_A must never see.
const LOC_FOREIGN = uuidv7()
const FOREIGN_ROUTE = uuidv7()

// TENANT_LIST fixtures: LIST_LOC_1 has 2 active + 1 inactive producers, LIST_LOC_2 has 1 active.
const LIST_LOC_1 = uuidv7()
const LIST_LOC_2 = uuidv7()
const LIST_R1 = uuidv7() // tuesday, DRIVER_USER, [LOC_1, LOC_2], enabled quality test
const LIST_R2 = uuidv7() // monday,  DRIVER_USER, [LOC_2],       disabled quality test
const LIST_R3 = uuidv7() // tuesday, SECOND_DRIVER, [LOC_1],     no quality tests

const ROSTER_DATE = '2026-07-16'

describe('routes queries (read side, tenant-scoped)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let service: ReturnType<typeof createRoutesService>
  let catalog: ReturnType<typeof createCatalogService>
  let queries: ReturnType<typeof routesQueries>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    service = createRoutesService(db)
    catalog = createCatalogService(db)
    queries = routesQueries(db)

    await db.insert(companies).values([
      { id: TENANT_A, name: 'Test Dairy' },
      { id: TENANT_B, name: 'Other Dairy' },
      { id: TENANT_LIST, name: 'List Dairy' },
    ])
    await db.insert(users).values([
      { id: DRIVER_USER, name: 'Driver One', phoneCountryCode: '55', phoneNumber: '11900000001' },
      { id: SECOND_DRIVER, name: 'Driver Two', phoneCountryCode: '55', phoneNumber: '11900000002' },
      { id: OTHER_USER, name: 'Admin Only', phoneCountryCode: '55', phoneNumber: '11900000003' },
    ])
    await db.insert(memberships).values([
      { id: uuidv7(), userId: DRIVER_USER, companyId: TENANT_A, roles: ['driver'], active: true },
      { id: uuidv7(), userId: SECOND_DRIVER, companyId: TENANT_A, roles: ['driver'], active: true },
      { id: uuidv7(), userId: OTHER_USER, companyId: TENANT_A, roles: ['admin'], active: true },
      { id: uuidv7(), userId: DRIVER_USER, companyId: TENANT_B, roles: ['driver'], active: true },
      {
        id: uuidv7(),
        userId: DRIVER_USER,
        companyId: TENANT_LIST,
        roles: ['driver'],
        active: true,
      },
      {
        id: uuidv7(),
        userId: SECOND_DRIVER,
        companyId: TENANT_LIST,
        roles: ['driver'],
        active: true,
      },
    ])

    // TENANT_A catalog.
    await catalog.createLocality(TENANT_A, { id: LOC_A, name: 'Loc A' })
    await catalog.createLocality(TENANT_A, { id: LOC_B, name: 'Loc B' })
    await catalog.createLocality(TENANT_A, { id: LOC_OFF, name: 'Loc Off' })
    await catalog.setLocalityActive(TENANT_A, { id: uuidv7(), locality_id: LOC_OFF, active: false })
    await catalog.createProducer(TENANT_A, {
      id: PROD_A1,
      name: 'Ana',
      locality_id: LOC_A,
      active: true,
    })
    await catalog.createProducer(TENANT_A, {
      id: PROD_A2,
      name: 'Bia',
      locality_id: LOC_A,
      active: true,
    })
    await catalog.createProducer(TENANT_A, {
      id: PROD_A_OFF,
      name: 'Off',
      locality_id: LOC_A,
      active: false,
    })

    // TENANT_B fixture: the foreign route the tenant-scoping cases read against.
    await catalog.createLocality(TENANT_B, { id: LOC_FOREIGN, name: 'Foreign' })
    await service.createRoute(TENANT_B, {
      id: FOREIGN_ROUTE,
      name: 'Rota Alheia',
      weekday: 'monday',
      driver_id: DRIVER_USER,
      locality_ids: [LOC_FOREIGN],
      quality: { tests: [] },
    })

    // TENANT_LIST: exactly 3 routes, created in a known order (UUIDv7 ids page in creation order).
    await catalog.createLocality(TENANT_LIST, { id: LIST_LOC_1, name: 'List One' })
    await catalog.createLocality(TENANT_LIST, { id: LIST_LOC_2, name: 'List Two' })
    for (const [id, name, active] of [
      [uuidv7(), 'P1', true],
      [uuidv7(), 'P2', true],
      [uuidv7(), 'P Off', false],
    ] as const) {
      await catalog.createProducer(TENANT_LIST, { id, name, locality_id: LIST_LOC_1, active })
    }
    await catalog.createProducer(TENANT_LIST, {
      id: uuidv7(),
      name: 'P3',
      locality_id: LIST_LOC_2,
      active: true,
    })
    await service.createRoute(TENANT_LIST, {
      id: LIST_R1,
      name: 'Rota Um',
      weekday: 'tuesday',
      driver_id: DRIVER_USER,
      locality_ids: [LIST_LOC_1, LIST_LOC_2],
      quality: { tests: [{ type: 'temperature', enabled: true, evidence: 'photo' }] },
    })
    await service.createRoute(TENANT_LIST, {
      id: LIST_R2,
      name: 'Rota Dois',
      weekday: 'monday',
      driver_id: DRIVER_USER,
      locality_ids: [LIST_LOC_2],
      quality: { tests: [{ type: 'temperature', enabled: false, evidence: 'none' }] },
    })
    await service.createRoute(TENANT_LIST, {
      id: LIST_R3,
      name: 'Rota Tres',
      weekday: 'tuesday',
      driver_id: SECOND_DRIVER,
      locality_ids: [LIST_LOC_1],
      quality: { tests: [] },
    })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  it('list pages by id with the cursor and carries the counts', async () => {
    const first = await queries.list(TENANT_LIST, { limit: 2 })
    expect(first.items).toHaveLength(2)
    expect(first.next_cursor).toBe(LIST_R2)
    expect(first.active_total).toBe(3)

    expect(first.items[0]).toEqual({
      route_id: LIST_R1,
      name: 'Rota Um',
      weekday: 'tuesday',
      driver: { id: DRIVER_USER, name: 'Driver One' },
      localities_count: 2,
      producers_count: 3, // 2 active on LIST_LOC_1 + 1 on LIST_LOC_2; the inactive one NOT counted
      quality_active: true,
    })
    expect(first.items[1]).toMatchObject({
      route_id: LIST_R2,
      localities_count: 1,
      producers_count: 1,
      quality_active: false,
    })

    const second = await queries.list(TENANT_LIST, { limit: 2, cursor: first.next_cursor ?? '' })
    expect(second.items).toHaveLength(1)
    expect(second.items[0]).toMatchObject({
      route_id: LIST_R3,
      driver: { id: SECOND_DRIVER, name: 'Driver Two' },
      quality_active: false,
    })
    expect(second.next_cursor).toBeNull()
    expect(second.active_total).toBe(3)
  })

  it('list filters by weekday and driver_id but active_total stays the company total', async () => {
    const byWeekday = await queries.list(TENANT_LIST, { weekday: 'tuesday' })
    expect(byWeekday.items.map((i) => i.route_id)).toEqual([LIST_R1, LIST_R3])
    expect(byWeekday.active_total).toBe(3)

    const byDriver = await queries.list(TENANT_LIST, { driver_id: SECOND_DRIVER })
    expect(byDriver.items.map((i) => i.route_id)).toEqual([LIST_R3])
    expect(byDriver.active_total).toBe(3)

    const both = await queries.list(TENANT_LIST, { weekday: 'monday', driver_id: SECOND_DRIVER })
    expect(both.items).toEqual([])
    expect(both.active_total).toBe(3)
  })

  it('editor returns the options universe without a route_id', async () => {
    const result = await queries.editor(TENANT_A, {})
    expect(result).not.toBeNull()
    expect(result?.route).toBeUndefined()
    expect(result?.available_drivers).toEqual([
      { id: DRIVER_USER, name: 'Driver One' },
      { id: SECOND_DRIVER, name: 'Driver Two' },
    ])
    expect(result?.localities).toEqual([
      { id: LOC_A, name: 'Loc A', producers_count: 2 },
      { id: LOC_B, name: 'Loc B', producers_count: 0 },
    ])
    expect(result?.weekday_options).toEqual([
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
    ])
  })

  it('editor returns the route block when route_id is given', async () => {
    const routeId = uuidv7()
    await service.createRoute(TENANT_A, {
      id: routeId,
      name: 'Rota Editor',
      weekday: 'friday',
      driver_id: DRIVER_USER,
      locality_ids: [LOC_A, LOC_B],
      quality: { tests: [{ type: 'temperature', enabled: true, evidence: 'photo' }] },
    })

    const result = await queries.editor(TENANT_A, { route_id: routeId })
    expect(result?.route).toEqual({
      route_id: routeId,
      name: 'Rota Editor',
      weekday: 'friday',
      driver_id: DRIVER_USER,
      substitute_driver_id: null,
      locality_ids: [LOC_A, LOC_B],
      quality: { tests: [{ type: 'temperature', enabled: true, evidence: 'photo' }] },
    })
  })

  it('editor returns null for a foreign route_id', async () => {
    expect(await queries.editor(TENANT_A, { route_id: FOREIGN_ROUTE })).toBeNull()
  })

  it('model projects names and quality.active', async () => {
    const routeId = uuidv7()
    await service.createRoute(TENANT_A, {
      id: routeId,
      name: 'Rota Modelo',
      weekday: 'wednesday',
      driver_id: DRIVER_USER,
      substitute_driver_id: SECOND_DRIVER,
      locality_ids: [LOC_A],
      quality: { tests: [{ type: 'ph', enabled: false, evidence: 'none' }] },
    })

    const result = await queries.model(TENANT_A, routeId)
    expect(result).toEqual({
      name: 'Rota Modelo',
      weekday: 'wednesday',
      driver: { id: DRIVER_USER, name: 'Driver One' },
      substitute_driver: { id: SECOND_DRIVER, name: 'Driver Two' },
      localities: [{ id: LOC_A, name: 'Loc A', producers_count: 2 }],
      quality: { active: false, tests: [{ type: 'ph', enabled: false, evidence: 'none' }] },
    })
  })

  it('changelog derives init/add/remove across versions and paginates', async () => {
    const routeId = uuidv7()
    await service.createRoute(TENANT_A, {
      id: routeId,
      name: 'Rota Historia',
      weekday: 'thursday',
      driver_id: DRIVER_USER,
      locality_ids: [LOC_A],
      quality: { tests: [] },
    })
    await service.composeLocalities(TENANT_A, {
      id: uuidv7(),
      route_id: routeId,
      locality_ids: [LOC_A, LOC_B],
    })
    await service.composeLocalities(TENANT_A, {
      id: uuidv7(),
      route_id: routeId,
      locality_ids: [LOC_B],
    })

    const full = await queries.changelog(TENANT_A, { route_id: routeId, limit: 50 })
    expect(full?.items).toEqual([
      { type: 'remove', locality_name: 'Loc A', date: expect.any(String) },
      { type: 'add', locality_name: 'Loc B', date: expect.any(String) },
      { type: 'init', date: expect.any(String) },
    ])
    for (const item of full?.items ?? []) {
      expect(item.date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
    }
    expect(full?.next_cursor).toBeNull()

    // Cursor convention: next_cursor = String(lastPageVersion.versionNo); next page < cursor.
    const page1 = await queries.changelog(TENANT_A, { route_id: routeId, limit: 1 })
    expect(page1?.items).toEqual([
      { type: 'remove', locality_name: 'Loc A', date: expect.any(String) },
    ])
    expect(page1?.next_cursor).toBe('3')

    const page2 = await queries.changelog(TENANT_A, { route_id: routeId, limit: 1, cursor: '3' })
    expect(page2?.items).toEqual([
      { type: 'add', locality_name: 'Loc B', date: expect.any(String) },
    ])
    expect(page2?.next_cursor).toBe('2')

    const page3 = await queries.changelog(TENANT_A, { route_id: routeId, limit: 1, cursor: '2' })
    expect(page3?.items).toEqual([{ type: 'init', date: expect.any(String) }])
    expect(page3?.next_cursor).toBeNull()
  })

  it('roster resolves current route composition ∩ current locality compositions', async () => {
    // Dedicated localities so earlier editor/model assertions on LOC_A/LOC_B stay untouched.
    const rosterLoc1 = uuidv7()
    const rosterLoc2 = uuidv7()
    await catalog.createLocality(TENANT_A, { id: rosterLoc1, name: 'Roster One' })
    await catalog.createLocality(TENANT_A, { id: rosterLoc2, name: 'Roster Two' })
    const p1 = uuidv7()
    const p2 = uuidv7()
    const p3 = uuidv7()
    await catalog.createProducer(TENANT_A, {
      id: p1,
      name: 'Rosa',
      locality_id: rosterLoc1,
      active: true,
    })
    await catalog.createProducer(TENANT_A, {
      id: p2,
      name: 'Rui',
      locality_id: rosterLoc1,
      active: true,
    })
    await catalog.createProducer(TENANT_A, {
      id: p3,
      name: 'Rita',
      locality_id: rosterLoc2,
      active: true,
    })
    // Created inactive → never enters the locality composition → never on a roster.
    await catalog.createProducer(TENANT_A, {
      id: uuidv7(),
      name: 'Nunca',
      locality_id: rosterLoc1,
      active: false,
    })

    const routeId = uuidv7()
    await service.createRoute(TENANT_A, {
      id: routeId,
      name: 'Rota Roster',
      weekday: 'saturday',
      driver_id: DRIVER_USER,
      locality_ids: [rosterLoc1, rosterLoc2],
      quality: { tests: [] },
    })

    const initial = await queries.roster(TENANT_A, { route_id: routeId, date: ROSTER_DATE })
    expect(initial?.producers).toEqual([
      {
        producer_id: p1,
        name: 'Rosa',
        locality_id: rosterLoc1,
        locality_name: 'Roster One',
        active: true,
      },
      {
        producer_id: p2,
        name: 'Rui',
        locality_id: rosterLoc1,
        locality_name: 'Roster One',
        active: true,
      },
      {
        producer_id: p3,
        name: 'Rita',
        locality_id: rosterLoc2,
        locality_name: 'Roster Two',
        active: true,
      },
    ])

    // Deactivating a producer mints a new locality version without it → drops off the roster.
    await catalog.setProducerActive(TENANT_A, { id: uuidv7(), producer_id: p2, active: false })
    const afterDeactivate = await queries.roster(TENANT_A, { route_id: routeId, date: ROSTER_DATE })
    expect(afterDeactivate?.producers.map((p) => p.producer_id)).toEqual([p1, p3])

    // Removing a locality from the route composition drops its producers.
    await service.composeLocalities(TENANT_A, {
      id: uuidv7(),
      route_id: routeId,
      locality_ids: [rosterLoc1],
    })
    const afterCompose = await queries.roster(TENANT_A, { route_id: routeId, date: ROSTER_DATE })
    expect(afterCompose?.producers.map((p) => p.producer_id)).toEqual([p1])
  })

  it('roster/model/changelog return null for an unknown or foreign route', async () => {
    const unknown = uuidv7()
    expect(await queries.roster(TENANT_A, { route_id: unknown, date: ROSTER_DATE })).toBeNull()
    expect(await queries.model(TENANT_A, unknown)).toBeNull()
    expect(await queries.changelog(TENANT_A, { route_id: unknown })).toBeNull()

    expect(
      await queries.roster(TENANT_A, { route_id: FOREIGN_ROUTE, date: ROSTER_DATE }),
    ).toBeNull()
    expect(await queries.model(TENANT_A, FOREIGN_ROUTE)).toBeNull()
    expect(await queries.changelog(TENANT_A, { route_id: FOREIGN_ROUTE })).toBeNull()
  })
})
