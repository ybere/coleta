import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { and, asc, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { runMigrations } from '../../db/migrate'
import { companies, users } from '../identity/schema'
import { routes, routeVersions } from '../routes/schema'
import { uuidv7 } from './repository'
import { localities, localityVersions, producers } from './schema'
import { createCatalogService } from './service'

// Two isolated tenants. Generated once so every test shares the same owners.
const TENANT_A = uuidv7()
const TENANT_B = uuidv7()

// A user seeded in beforeAll to satisfy `routes.driver_id` in the route-reference guard test.
const DRIVER_USER = uuidv7()

describe('catalog service (#26 versioning, transactional)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let service: ReturnType<typeof createCatalogService>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    service = createCatalogService(db)
    // Seed the two tenants that own catalog rows so company_id satisfies its FK.
    await db.insert(companies).values({ id: TENANT_A, name: 'Test Dairy' })
    await db.insert(companies).values({ id: TENANT_B, name: 'Other Dairy' })
    // A driver for the route-reference guard test (routes.driver_id has a users FK).
    await db.insert(users).values({
      id: DRIVER_USER,
      name: 'Driver One',
      phoneCountryCode: '55',
      phoneNumber: '11900000001',
    })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  const versionsOf = (localityId: string) =>
    db
      .select()
      .from(localityVersions)
      .where(eq(localityVersions.localityId, localityId))
      .orderBy(asc(localityVersions.versionNo))

  const localityById = async (companyId: string, id: string) => {
    const rows = await db
      .select()
      .from(localities)
      .where(and(eq(localities.id, id), eq(localities.companyId, companyId)))
    return rows[0]
  }

  const producerById = async (id: string) => {
    const rows = await db.select().from(producers).where(eq(producers.id, id))
    return rows[0]
  }

  it('createLocality → locality row + genesis v1 (empty) + currentVersionId set', async () => {
    const id = uuidv7()
    const result = await service.createLocality(TENANT_A, { id, name: 'Vale Verde' })
    expect(result).toEqual({ status: 'accepted', id })

    const locality = await localityById(TENANT_A, id)
    expect(locality?.name).toBe('Vale Verde')
    expect(locality?.active).toBe(true)

    const versions = await versionsOf(id)
    expect(versions).toHaveLength(1)
    expect(versions[0]?.versionNo).toBe(1)
    expect(versions[0]?.memberIds).toEqual([])
    expect(versions[0]?.reason).toBe('genesis')
    expect(locality?.currentVersionId).toBe(versions[0]?.id)
  })

  it('createProducer (active) → new version on destination with reason create-producer', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'L' })
    const producerId = uuidv7()

    const result = await service.createProducer(TENANT_A, {
      id: producerId,
      name: 'Sítio A',
      locality_id: localityId,
      active: true,
    })
    expect(result).toEqual({ status: 'accepted', id: producerId })

    const versions = await versionsOf(localityId)
    expect(versions).toHaveLength(2)
    expect(versions[1]?.versionNo).toBe(2)
    expect(versions[1]?.reason).toBe('create-producer')
    expect(versions[1]?.memberIds).toEqual([producerId])

    const locality = await localityById(TENANT_A, localityId)
    expect(locality?.currentVersionId).toBe(versions[1]?.id)
  })

  it('createProducer (inactive) → no new version', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'L' })

    const result = await service.createProducer(TENANT_A, {
      id: uuidv7(),
      name: 'Idle',
      locality_id: localityId,
      active: false,
    })
    expect(result.status).toBe('accepted')

    const versions = await versionsOf(localityId)
    expect(versions).toHaveLength(1)
  })

  it('createProducer into unknown locality → rejected', async () => {
    const result = await service.createProducer(TENANT_A, {
      id: uuidv7(),
      name: 'Orphan',
      locality_id: uuidv7(),
      active: true,
    })
    expect(result.status).toBe('rejected')
  })

  it('describeProducer / describeLocality → no new version, fields updated', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'Before' })
    const producerId = uuidv7()
    await service.createProducer(TENANT_A, {
      id: producerId,
      name: 'P Before',
      locality_id: localityId,
      active: true,
    })
    const before = await versionsOf(localityId)

    const locResult = await service.describeLocality(TENANT_A, {
      id: localityId,
      name: 'After',
      address: 'Rua 1',
    })
    expect(locResult.status).toBe('accepted')
    const prodResult = await service.describeProducer(TENANT_A, {
      id: producerId,
      name: 'P After',
      phone: '+5511999',
    })
    expect(prodResult.status).toBe('accepted')

    expect((await localityById(TENANT_A, localityId))?.name).toBe('After')
    expect((await producerById(producerId))?.name).toBe('P After')
    expect((await producerById(producerId))?.phone).toBe('+5511999')
    expect(await versionsOf(localityId)).toHaveLength(before.length)
  })

  it('describeLocality on a missing locality → rejected', async () => {
    const result = await service.describeLocality(TENANT_A, { id: uuidv7(), name: 'ghost' })
    expect(result.status).toBe('rejected')
  })

  it('moveProducer (active) → two versions (move-out origin, move-in dest)', async () => {
    const origin = uuidv7()
    const destination = uuidv7()
    await service.createLocality(TENANT_A, { id: origin, name: 'Origin' })
    await service.createLocality(TENANT_A, { id: destination, name: 'Destination' })
    const producerId = uuidv7()
    await service.createProducer(TENANT_A, {
      id: producerId,
      name: 'Mover',
      locality_id: origin,
      active: true,
    })

    const result = await service.moveProducer(TENANT_A, {
      id: uuidv7(),
      producer_id: producerId,
      to_locality_id: destination,
    })
    expect(result.status).toBe('accepted')

    expect((await producerById(producerId))?.localityId).toBe(destination)

    const originVersions = await versionsOf(origin)
    expect(originVersions).toHaveLength(3) // genesis, create-producer, move-out
    expect(originVersions[2]?.reason).toBe('move-out')
    expect(originVersions[2]?.memberIds).toEqual([])

    const destVersions = await versionsOf(destination)
    expect(destVersions).toHaveLength(2) // genesis, move-in
    expect(destVersions[1]?.reason).toBe('move-in')
    expect(destVersions[1]?.memberIds).toEqual([producerId])
  })

  it('moveProducer to the same locality → rejected, nothing changes', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'Stay' })
    const producerId = uuidv7()
    await service.createProducer(TENANT_A, {
      id: producerId,
      name: 'P',
      locality_id: localityId,
      active: true,
    })
    const before = await versionsOf(localityId)

    const result = await service.moveProducer(TENANT_A, {
      id: uuidv7(),
      producer_id: producerId,
      to_locality_id: localityId,
    })
    expect(result.status).toBe('rejected')
    expect(await versionsOf(localityId)).toHaveLength(before.length)
    expect((await producerById(producerId))?.localityId).toBe(localityId)
  })

  it('setProducerActive deactivate/activate emits versions; same-value is a no-op', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'L' })
    const producerId = uuidv7()
    await service.createProducer(TENANT_A, {
      id: producerId,
      name: 'P',
      locality_id: localityId,
      active: true,
    }) // v2 [producerId]

    await service.setProducerActive(TENANT_A, {
      id: uuidv7(),
      producer_id: producerId,
      active: false,
    })
    let versions = await versionsOf(localityId)
    expect(versions).toHaveLength(3)
    expect(versions[2]?.reason).toBe('set-active')
    expect(versions[2]?.memberIds).toEqual([])

    await service.setProducerActive(TENANT_A, {
      id: uuidv7(),
      producer_id: producerId,
      active: true,
    })
    versions = await versionsOf(localityId)
    expect(versions).toHaveLength(4)
    expect(versions[3]?.memberIds).toEqual([producerId])

    const noop = await service.setProducerActive(TENANT_A, {
      id: uuidv7(),
      producer_id: producerId,
      active: true,
    })
    expect(noop.status).toBe('accepted')
    expect(await versionsOf(localityId)).toHaveLength(4)
  })

  it('setLocalityActive archive is rejected while an active producer remains', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'L' })
    await service.createProducer(TENANT_A, {
      id: uuidv7(),
      name: 'P',
      locality_id: localityId,
      active: true,
    })

    const result = await service.setLocalityActive(TENANT_A, {
      id: uuidv7(),
      locality_id: localityId,
      active: false,
    })
    expect(result.status).toBe('rejected')
    expect((await localityById(TENANT_A, localityId))?.active).toBe(true)
  })

  it('setLocalityActive archives an empty locality', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'Empty' })

    const result = await service.setLocalityActive(TENANT_A, {
      id: uuidv7(),
      locality_id: localityId,
      active: false,
    })
    expect(result.status).toBe('accepted')
    expect((await localityById(TENANT_A, localityId))?.active).toBe(false)
  })

  it('setLocalityActive(false) is rejected while a route references the locality', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'Referenced' })
    // Reference it from a route's CURRENT version (direct inserts — the routes service is another module).
    const routeId = uuidv7()
    const versionId = uuidv7()
    await db.insert(routes).values({
      id: routeId,
      companyId: TENANT_A,
      name: 'Rota X',
      weekday: 'monday',
      driverId: DRIVER_USER, // a `users` row seeded in this suite's beforeAll (add the insert there)
    })
    await db.insert(routeVersions).values({
      id: versionId,
      routeId,
      versionNo: 1,
      localityIds: [localityId],
      reason: 'init',
    })
    await db.update(routes).set({ currentVersionId: versionId }).where(eq(routes.id, routeId))

    const result = await service.setLocalityActive(TENANT_A, {
      id: uuidv7(),
      locality_id: localityId,
      active: false,
    })
    expect(result).toMatchObject({ status: 'rejected', reason: 'locality is referenced by routes' })

    // A locality only in an OLD version is archivable: repoint the route to an empty version.
    const emptyVersion = uuidv7()
    await db.insert(routeVersions).values({
      id: emptyVersion,
      routeId,
      versionNo: 2,
      localityIds: [],
      reason: 'compose',
    })
    await db.update(routes).set({ currentVersionId: emptyVersion }).where(eq(routes.id, routeId))
    const after = await service.setLocalityActive(TENANT_A, {
      id: uuidv7(),
      locality_id: localityId,
      active: false,
    })
    expect(after).toMatchObject({ status: 'accepted' })
  })

  it('idempotency: duplicate createLocality / createProducer → duplicate, no extra rows', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'L' })
    const dupLocality = await service.createLocality(TENANT_A, { id: localityId, name: 'L again' })
    expect(dupLocality).toEqual({ status: 'duplicate', id: localityId })
    expect(await db.select().from(localities).where(eq(localities.id, localityId))).toHaveLength(1)

    const producerId = uuidv7()
    await service.createProducer(TENANT_A, {
      id: producerId,
      name: 'P',
      locality_id: localityId,
      active: true,
    })
    const versionsBefore = await versionsOf(localityId)
    const dupProducer = await service.createProducer(TENANT_A, {
      id: producerId,
      name: 'P again',
      locality_id: localityId,
      active: true,
    })
    expect(dupProducer.status).toBe('duplicate')
    expect(await db.select().from(producers).where(eq(producers.id, producerId))).toHaveLength(1)
    expect(await versionsOf(localityId)).toHaveLength(versionsBefore.length)
  })

  it('tenant isolation: tenant B cannot read or mutate tenant A data', async () => {
    const localityId = uuidv7()
    await service.createLocality(TENANT_A, { id: localityId, name: 'A-owned' })

    const describe = await service.describeLocality(TENANT_B, { id: localityId, name: 'hacked' })
    expect(describe.status).toBe('rejected')
    expect((await localityById(TENANT_A, localityId))?.name).toBe('A-owned')

    const createProducer = await service.createProducer(TENANT_B, {
      id: uuidv7(),
      name: 'X',
      locality_id: localityId,
      active: true,
    })
    expect(createProducer.status).toBe('rejected')

    const archive = await service.setLocalityActive(TENANT_B, {
      id: uuidv7(),
      locality_id: localityId,
      active: false,
    })
    expect(archive.status).toBe('rejected')
    expect((await localityById(TENANT_A, localityId))?.active).toBe(true)
  })
})
