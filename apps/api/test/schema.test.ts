import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runMigrations } from '../src/db/migrate'
import { localities, localityVersions, producers } from '../src/modules/catalog/schema'
import { companies } from '../src/modules/identity/schema'
import { databaseConfigOf } from './support/database-config'

// Valid UUIDv7 literals (version nibble 7, variant 8-b). Two tenants.
const T1 = '01890000-0000-7000-8000-000000000001'
const T2 = '01890000-0000-7000-8000-000000000002'
const L1 = '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5a01'
const V1 = '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5a02'
const P1 = '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5a03'

describe('catalog schema', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    // Seed the tenant that owns the catalog rows below so company_id satisfies its FK.
    await db.insert(companies).values({ id: T1, name: 'Test Dairy' })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  it('round-trips a locality → version → producer respecting FKs and tenant', async () => {
    await db.insert(localities).values({ id: L1, companyId: T1, name: 'Vale Verde' })
    await db
      .insert(localityVersions)
      .values({ id: V1, localityId: L1, versionNo: 1, memberIds: [], reason: 'genesis' })
    await db.update(localities).set({ currentVersionId: V1 }).where(eq(localities.id, L1))
    await db.insert(producers).values({ id: P1, companyId: T1, name: 'Sítio A', localityId: L1 })

    const rows = await db.select().from(producers).where(eq(producers.companyId, T1))
    expect(rows).toHaveLength(1)
    expect(rows[0]?.localityId).toBe(L1)

    const others = await db.select().from(producers).where(eq(producers.companyId, T2))
    expect(others).toHaveLength(0)
  })

  it('rejects a producer referencing a non-existent locality (FK enforced)', async () => {
    await expect(
      db.insert(producers).values({
        id: '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5a04',
        companyId: T1,
        name: 'Orphan',
        localityId: '018f3e2a-7c3a-7b4e-89ab-0000000000ff',
      }),
    ).rejects.toBeTruthy()
  })

  it('rejects a duplicate (locality_id, version_no) — append-only invariant', async () => {
    // L1 already has version_no 1 (V1, from the round-trip test). A second row with the same
    // (locality_id, version_no) must violate the unique constraint, not silently duplicate.
    const duplicate = db.insert(localityVersions).values({
      id: '018f3e2a-7c3a-7b4e-89ab-1c2d3e4f5a05',
      localityId: L1,
      versionNo: 1,
      memberIds: [],
      reason: 'set-active',
    })

    // Drizzle wraps driver errors in a DrizzleQueryError ("Failed query: ..."), so assert on the Postgres
    // error underneath: 23505 is unique_violation, and the constraint name proves it is *our* index.
    const error = await duplicate.then(
      () => null,
      (e: { cause?: { code?: string; constraint_name?: string } }) => e,
    )
    expect(error?.cause).toMatchObject({
      code: '23505',
      constraint_name: 'locality_versions_locality_id_version_no_uq',
    })
  })
})
