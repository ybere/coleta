import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { createFakeStorage } from '../../../test/support/fake-storage'
import { runMigrations } from '../../db/migrate'
import { companies } from '../identity/schema'
import { createCompanyService } from './service'

const expectRefusal = async (action: Promise<unknown>, code: string) => {
  await expect(action).rejects.toMatchObject({ name: 'DomainError', code })
}

const COMPANY = uuidv7()
const NOW = new Date('2026-07-24T12:00:00Z')

/**
 * The logo is the SECOND consumer of the embedded `(key, status)` file reference — the first being the
 * user's photo. Same storage core, its own routes and its own format policy.
 */
describe('company logo', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let storage: ReturnType<typeof createFakeStorage>
  let service: ReturnType<typeof createCompanyService>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    storage = createFakeStorage()
    service = createCompanyService({ db, storage: storage.port, now: () => NOW })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  beforeEach(async () => {
    await db.delete(companies)
    await db.insert(companies).values({ id: COMPANY, name: 'Laticínio Boa Vista', acronym: 'LBV' })
  })

  const row = async () => {
    const rows = await db.select().from(companies).where(eq(companies.id, COMPANY)).limit(1)
    return rows[0]
  }

  it('reads a company with no logo', async () => {
    const detail = await service.detail(COMPANY)
    expect(detail).toMatchObject({
      company_id: COMPANY,
      name: 'Laticínio Boa Vista',
      acronym: 'LBV',
      logo_url: null,
      logo_status: null,
    })
  })

  it('refuses an unknown company', async () => {
    await expectRefusal(service.detail(uuidv7()), 'company not found')
  })

  it('mints a key under the company prefix and moves to uploading', async () => {
    const grant = await service.startLogoUpload(COMPANY, 'image/png')

    const company = await row()
    expect(company?.logoStatus).toBe('uploading')
    expect(company?.logoKey).toMatch(new RegExp(`^companies/${COMPANY}/logos/[0-9a-f-]+\\.png$`))
    expect(grant.upload_url).toContain(company?.logoKey as string)
    // No url while the bytes are still in flight.
    expect((await service.detail(COMPANY)).logo_url).toBeNull()
  })

  it('refuses a content type outside the logo policy, minting nothing', async () => {
    // SVG is deliberately not allowed: it is executable markup that a presigned GET would render inline.
    await expectRefusal(service.startLogoUpload(COMPANY, 'image/svg+xml'), 'unsupported media type')
    expect((await row())?.logoKey).toBeNull()
  })

  it('completes to available and serves a freshly presigned url', async () => {
    await service.startLogoUpload(COMPANY, 'image/png')
    const key = (await row())?.logoKey as string
    storage.put(key, { size: 40_000, contentType: 'image/png' })

    const detail = await service.completeLogoUpload(COMPANY)

    expect(detail.logo_status).toBe('available')
    expect(detail.logo_url).toContain(key)
  })

  it('marks failed when the bytes never landed', async () => {
    await service.startLogoUpload(COMPANY, 'image/png')
    const detail = await service.completeLogoUpload(COMPANY)
    expect(detail.logo_status).toBe('failed')
    expect(detail.logo_url).toBeNull()
  })

  it('marks failed when the real object exceeds the logo cap', async () => {
    await service.startLogoUpload(COMPANY, 'image/jpeg')
    const key = (await row())?.logoKey as string
    storage.put(key, { size: 10 * 1024 * 1024, contentType: 'image/jpeg' })
    expect((await service.completeLogoUpload(COMPANY)).logo_status).toBe('failed')
  })

  it('deletes the landed object when completion fails it for exceeding the cap', async () => {
    await service.startLogoUpload(COMPANY, 'image/jpeg')
    const key = (await row())?.logoKey as string
    // The oversize logo DID land before the HEAD caught it — the failed branch must not orphan it.
    storage.put(key, { size: 10 * 1024 * 1024, contentType: 'image/jpeg' })

    expect((await service.completeLogoUpload(COMPANY)).logo_status).toBe('failed')
    expect(storage.deletes).toContain(key)
    expect(storage.has(key)).toBe(false)
  })

  it('refuses completing when no upload lane was ever opened', async () => {
    await expectRefusal(service.completeLogoUpload(COMPANY), 'media not found')
  })

  it('re-uploading mints a NEW key and returns to uploading', async () => {
    await service.startLogoUpload(COMPANY, 'image/png')
    const first = (await row())?.logoKey as string
    storage.put(first, { size: 1000, contentType: 'image/png' })
    await service.completeLogoUpload(COMPANY)

    await service.startLogoUpload(COMPANY, 'image/png')
    expect((await row())?.logoKey).not.toBe(first)
    expect((await row())?.logoStatus).toBe('uploading')
  })

  it('re-uploading deletes the previously landed object', async () => {
    await service.startLogoUpload(COMPANY, 'image/png')
    const first = (await row())?.logoKey as string
    storage.put(first, { size: 1000, contentType: 'image/png' })
    await service.completeLogoUpload(COMPANY)

    // The new lane orphans the old object — it must be removed, not left in the bucket forever.
    await service.startLogoUpload(COMPANY, 'image/png')

    expect(storage.deletes).toContain(first)
    expect(storage.has(first)).toBe(false)
  })

  it('deleting clears the pair and removes the object', async () => {
    await service.startLogoUpload(COMPANY, 'image/png')
    const key = (await row())?.logoKey as string
    storage.put(key, { size: 1000, contentType: 'image/png' })
    await service.completeLogoUpload(COMPANY)

    await service.deleteLogo(COMPANY)

    const company = await row()
    expect(company?.logoKey).toBeNull()
    expect(company?.logoStatus).toBeNull()
    expect(storage.has(key)).toBe(false)
  })

  it('deleting with no logo is a no-op, not a refusal', async () => {
    await expect(service.deleteLogo(COMPANY)).resolves.toBeUndefined()
  })
})
