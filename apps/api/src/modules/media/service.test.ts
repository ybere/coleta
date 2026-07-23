import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { createFakeStorage } from '../../../test/support/fake-storage'
import { runMigrations } from '../../db/migrate'
import { companies } from '../identity/schema'
import { storageKey } from './port'
import { mediaQueries } from './queries'
import { mediaAssets } from './schema'
import { createMediaService } from './service'

/** Asserts that a write refused with the given problem code. Refusals are exceptions (ADR-0008). */
const expectRefusal = async (action: Promise<unknown>, code: string) => {
  await expect(action).rejects.toMatchObject({ name: 'DomainError', code })
}

const MB = 1024 * 1024

// Two isolated tenants, so cross-tenant reads must come back empty.
const TENANT_A = uuidv7()
const TENANT_B = uuidv7()

describe('media service (upload lane, transactional)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let storage: ReturnType<typeof createFakeStorage>
  let service: ReturnType<typeof createMediaService>
  let queries: ReturnType<typeof mediaQueries>

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    sql = postgres(database)
    db = drizzle(sql)
    storage = createFakeStorage()
    service = createMediaService({ db, storage: storage.port })
    queries = mediaQueries(db)
    await db.insert(companies).values({ id: TENANT_A, name: 'Test Dairy' })
    await db.insert(companies).values({ id: TENANT_B, name: 'Other Dairy' })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  const statusOf = async (id: string): Promise<string | undefined> => {
    const rows = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1)
    return rows[0]?.status
  }

  describe('createAsset', () => {
    it('registers a pending asset the client can already reference', async () => {
      const id = uuidv7()
      const { created } = await service.createAsset(TENANT_A, { id, type: 'photo' })
      expect(created).toBe(true)
      const asset = await queries.getAsset(TENANT_A, id)
      expect(asset).toMatchObject({ media_id: id, type: 'photo', status: 'pending' })
      // No bytes yet — the metadata the upload verifies is absent.
      expect(asset?.content_type).toBeUndefined()
      expect(asset?.uploaded_at).toBeUndefined()
    })

    it('is idempotent: re-registering the same id does not duplicate', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'video' })
      const second = await service.createAsset(TENANT_A, { id, type: 'video' })
      expect(second.created).toBe(false)
    })

    it('keeps a curated name when provided', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'video', name: 'Onboarding' })
      const asset = await queries.getAsset(TENANT_A, id)
      expect(asset?.name).toBe('Onboarding')
    })
  })

  describe('startUpload', () => {
    it('opens the lane, moves to uploading and returns a presigned url', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      const grant = await service.startUpload(TENANT_A, id, {
        content_type: 'image/jpeg',
        size: 2 * MB,
      })
      expect(grant.url).toContain(storageKey(TENANT_A, id))
      expect(await statusOf(id)).toBe('uploading')
    })

    it('refuses a content type outside the asset type policy', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      await expectRefusal(
        service.startUpload(TENANT_A, id, { content_type: 'video/mp4', size: 1 * MB }),
        'unsupported media type',
      )
    })

    it('refuses a declared size over the per-type cap', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      await expectRefusal(
        service.startUpload(TENANT_A, id, { content_type: 'image/png', size: 50 * MB }),
        'media too large',
      )
    })

    it('refuses an unknown asset', async () => {
      await expectRefusal(
        service.startUpload(TENANT_A, uuidv7(), { content_type: 'image/png', size: 1 * MB }),
        'media not found',
      )
    })
  })

  describe('completeUpload', () => {
    it('promotes to available when storage has the object, recording verified size', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 3 * MB })
      // Simulate the client's PUT landing bytes.
      storage.put(storageKey(TENANT_A, id), { size: 3 * MB, contentType: 'image/jpeg' })

      await service.completeUpload(TENANT_A, id)

      const asset = await queries.getAsset(TENANT_A, id)
      expect(asset?.status).toBe('available')
      expect(asset?.size).toBe(3 * MB)
      expect(asset?.uploaded_at).toBeDefined()
    })

    it('marks failed when the object never landed', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 3 * MB })
      // No storage.put — the upload did not land.
      await service.completeUpload(TENANT_A, id)
      expect(await statusOf(id)).toBe('failed')
    })

    it('marks failed when the real object exceeds the per-type cap', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 3 * MB })
      // The client lied about size at start; the HEAD sees the truth.
      storage.put(storageKey(TENANT_A, id), { size: 50 * MB, contentType: 'image/jpeg' })
      await service.completeUpload(TENANT_A, id)
      expect(await statusOf(id)).toBe('failed')
    })

    it('refuses an unknown asset', async () => {
      await expectRefusal(service.completeUpload(TENANT_A, uuidv7()), 'media not found')
    })
  })

  describe('patchName', () => {
    it('curates the library label', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'video' })
      await service.patchName(TENANT_A, id, { name: 'Quality test intro' })
      const asset = await queries.getAsset(TENANT_A, id)
      expect(asset?.name).toBe('Quality test intro')
    })

    it('refuses an unknown asset', async () => {
      await expectRefusal(service.patchName(TENANT_A, uuidv7(), { name: 'x' }), 'media not found')
    })
  })

  describe('deleteAsset', () => {
    it('removes the row and the stored object', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 1 * MB })
      storage.put(storageKey(TENANT_A, id), { size: 1 * MB, contentType: 'image/jpeg' })
      await service.completeUpload(TENANT_A, id)

      await service.deleteAsset(TENANT_A, id)

      expect(await queries.getAsset(TENANT_A, id)).toBeUndefined()
      expect(storage.has(storageKey(TENANT_A, id))).toBe(false)
    })

    it('refuses an unknown asset', async () => {
      await expectRefusal(service.deleteAsset(TENANT_A, uuidv7()), 'media not found')
    })
  })

  describe('tenant isolation', () => {
    it('does not read another tenant asset', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      expect(await queries.getAsset(TENANT_B, id)).toBeUndefined()
    })

    it('cannot start an upload against another tenant asset', async () => {
      const id = uuidv7()
      await service.createAsset(TENANT_A, { id, type: 'photo' })
      await expectRefusal(
        service.startUpload(TENANT_B, id, { content_type: 'image/png', size: 1 * MB }),
        'media not found',
      )
    })
  })

  describe('listAssets (keyset)', () => {
    it('filters by type and paginates by id', async () => {
      const tenant = uuidv7()
      await db.insert(companies).values({ id: tenant, name: 'Paged Dairy' })
      const ids: string[] = []
      for (let i = 0; i < 3; i++) {
        const id = uuidv7()
        ids.push(id)
        await service.createAsset(tenant, { id, type: 'audio', name: `clip ${i}` })
      }
      // A photo that the type filter must exclude.
      await service.createAsset(tenant, { id: uuidv7(), type: 'photo' })

      const first = await queries.listAssets(tenant, { type: 'audio', limit: 2 })
      expect(first.items).toHaveLength(2)
      expect(first.next_cursor).toBe(ids[1])

      const second = await queries.listAssets(tenant, {
        type: 'audio',
        limit: 2,
        cursor: first.next_cursor ?? undefined,
      })
      expect(second.items).toHaveLength(1)
      expect(second.items[0]?.media_id).toBe(ids[2])
      expect(second.next_cursor).toBeNull()
    })

    it('searches by name', async () => {
      const tenant = uuidv7()
      await db.insert(companies).values({ id: tenant, name: 'Search Dairy' })
      await service.createAsset(tenant, { id: uuidv7(), type: 'video', name: 'Milking guide' })
      await service.createAsset(tenant, { id: uuidv7(), type: 'video', name: 'Cleaning guide' })
      const found = await queries.listAssets(tenant, { search: 'milking' })
      expect(found.items).toHaveLength(1)
      expect(found.items[0]?.name).toBe('Milking guide')
    })
  })
})
