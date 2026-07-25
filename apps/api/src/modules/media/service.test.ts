import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseConfigOf } from '../../../test/support/database-config'
import { createFakeStorage } from '../../../test/support/fake-storage'
import { runMigrations } from '../../db/migrate'
import { createStorageService } from '../../storage/service'
import { companies } from '../identity/schema'
import { mediaQueries } from './queries'
import { media } from './schema'
import { createMediaService } from './service'

/** Asserts that a write refused with the given problem code. Refusals are exceptions (ADR-0008). */
const expectRefusal = async (action: Promise<unknown>, code: string) => {
  await expect(action).rejects.toMatchObject({ name: 'DomainError', code })
}

const MB = 1024 * 1024

// Two isolated tenants, so cross-tenant reads must come back empty.
const TENANT_A = uuidv7()
const TENANT_B = uuidv7()

describe('media library service (key-based upload lane)', () => {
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
    service = createMediaService({ db, storage: createStorageService(storage.port) })
    queries = mediaQueries(db)
    await db.insert(companies).values({ id: TENANT_A, name: 'Test Dairy' })
    await db.insert(companies).values({ id: TENANT_B, name: 'Other Dairy' })
  }, 180_000)

  afterAll(async () => {
    await sql?.end()
    await container?.stop()
  })

  const rowOf = async (id: string) => {
    const rows = await db.select().from(media).where(eq(media.id, id)).limit(1)
    return rows[0]
  }

  /** The key is MINTED by the server and random, so a test learns it by reading the row back. */
  const keyOf = async (id: string): Promise<string> => {
    const row = await rowOf(id)
    if (!row?.key) throw new Error('no key on the row')
    return row.key
  }

  describe('createItem', () => {
    it('registers a pending item with no key until an upload is opened', async () => {
      const id = uuidv7()
      const { created } = await service.createItem(TENANT_A, { id, type: 'photo' })
      expect(created).toBe(true)
      const item = await queries.getItem(TENANT_A, id)
      expect(item).toMatchObject({ media_id: id, type: 'photo', status: 'pending' })
      // No lane opened yet: no key, and none of the metadata the upload verifies.
      expect((await rowOf(id))?.key).toBeNull()
      expect(item?.uploaded_at).toBeUndefined()
    })

    it('is idempotent: re-registering the same id does not duplicate', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'video' })
      const second = await service.createItem(TENANT_A, { id, type: 'video' })
      expect(second.created).toBe(false)
    })

    it('keeps a curated name when provided', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'video', name: 'Onboarding' })
      expect((await queries.getItem(TENANT_A, id))?.name).toBe('Onboarding')
    })
  })

  describe('startUpload', () => {
    it('mints and STORES a key, moves to uploading, and returns a presigned url for it', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      const grant = await service.startUpload(TENANT_A, id, {
        content_type: 'image/jpeg',
        size: 2 * MB,
      })
      const row = await rowOf(id)
      expect(row?.status).toBe('uploading')
      // The key is persisted (not derived) and the presigned PUT points at exactly that key.
      expect(row?.key).toBeTruthy()
      expect(grant.url).toContain(row?.key as string)
      // Owner-first layout, and the extension comes from the validated content type — readable, but
      // nothing depends on parsing it back.
      expect(row?.key).toMatch(new RegExp(`^companies/${TENANT_A}/medias/[0-9a-f-]+\\.jpg$`))
    })

    it('refuses a content type outside the asset type policy', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await expectRefusal(
        service.startUpload(TENANT_A, id, { content_type: 'video/mp4', size: 1 * MB }),
        'unsupported media type',
      )
    })

    it('refuses a declared size over the per-type cap', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await expectRefusal(
        service.startUpload(TENANT_A, id, { content_type: 'image/png', size: 50 * MB }),
        'media too large',
      )
    })

    it('refuses an unknown item', async () => {
      await expectRefusal(
        service.startUpload(TENANT_A, uuidv7(), { content_type: 'image/png', size: 1 * MB }),
        'media not found',
      )
    })

    it('deletes the previously minted object when the lane is re-opened', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 1 * MB })
      const firstKey = await keyOf(id)
      storage.put(firstKey, { size: 1 * MB, contentType: 'image/jpeg' })

      // Re-opening after the presigned URL expired mints a FRESH key; the old object must not linger.
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 1 * MB })
      const secondKey = await keyOf(id)

      expect(secondKey).not.toBe(firstKey)
      expect(storage.deletes).toContain(firstKey)
      expect(storage.has(firstKey)).toBe(false)
    })
  })

  describe('completeUpload', () => {
    it('promotes to available when storage has the object, recording the VERIFIED size', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 3 * MB })
      storage.put(await keyOf(id), { size: 3 * MB, contentType: 'image/jpeg' })

      await service.completeUpload(TENANT_A, id)

      const item = await queries.getItem(TENANT_A, id)
      expect(item?.status).toBe('available')
      expect(item?.size).toBe(3 * MB)
      expect(item?.uploaded_at).toBeDefined()
    })

    it('marks failed when the object never landed', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 3 * MB })
      // No storage.put — the upload did not land.
      await service.completeUpload(TENANT_A, id)
      expect((await rowOf(id))?.status).toBe('failed')
    })

    it('marks failed when the real object exceeds the per-type cap', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 3 * MB })
      // The client under-declared at start; the HEAD sees the truth.
      storage.put(await keyOf(id), { size: 50 * MB, contentType: 'image/jpeg' })
      await service.completeUpload(TENANT_A, id)
      expect((await rowOf(id))?.status).toBe('failed')
    })

    it('deletes the landed object when completion fails it for exceeding the cap', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 3 * MB })
      const key = await keyOf(id)
      // The oversize object DID land before the truth was known — the failed branch must not orphan it.
      storage.put(key, { size: 50 * MB, contentType: 'image/jpeg' })

      await service.completeUpload(TENANT_A, id)

      expect((await rowOf(id))?.status).toBe('failed')
      expect(storage.deletes).toContain(key)
      expect(storage.has(key)).toBe(false)
    })

    it('refuses completing an item whose upload lane was never opened', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await expectRefusal(service.completeUpload(TENANT_A, id), 'media not found')
    })

    it('refuses an unknown item', async () => {
      await expectRefusal(service.completeUpload(TENANT_A, uuidv7()), 'media not found')
    })
  })

  describe('patchName', () => {
    it('curates the library label', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'video' })
      await service.patchName(TENANT_A, id, { name: 'Quality test intro' })
      expect((await queries.getItem(TENANT_A, id))?.name).toBe('Quality test intro')
    })

    it('refuses an unknown item', async () => {
      await expectRefusal(service.patchName(TENANT_A, uuidv7(), { name: 'x' }), 'media not found')
    })
  })

  describe('deleteItem', () => {
    it('removes the row and the stored object', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 1 * MB })
      const key = await keyOf(id)
      storage.put(key, { size: 1 * MB, contentType: 'image/jpeg' })
      await service.completeUpload(TENANT_A, id)

      await service.deleteItem(TENANT_A, id)

      expect(await queries.getItem(TENANT_A, id)).toBeUndefined()
      expect(storage.has(key)).toBe(false)
    })

    it('refuses an unknown item', async () => {
      await expectRefusal(service.deleteItem(TENANT_A, uuidv7()), 'media not found')
    })
  })

  describe('downloadUrl', () => {
    it('presigns a read for an available item', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await service.startUpload(TENANT_A, id, { content_type: 'image/jpeg', size: 1 * MB })
      const key = await keyOf(id)
      storage.put(key, { size: 1 * MB, contentType: 'image/jpeg' })
      await service.completeUpload(TENANT_A, id)

      const grant = await service.downloadUrl(TENANT_A, id)
      expect(grant.url).toContain(key)
    })

    it('refuses while the bytes have not landed', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await expectRefusal(service.downloadUrl(TENANT_A, id), 'media not found')
    })
  })

  describe('tenant isolation', () => {
    it('does not read another tenant item', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      expect(await queries.getItem(TENANT_B, id)).toBeUndefined()
    })

    it('cannot start an upload against another tenant item', async () => {
      const id = uuidv7()
      await service.createItem(TENANT_A, { id, type: 'photo' })
      await expectRefusal(
        service.startUpload(TENANT_B, id, { content_type: 'image/png', size: 1 * MB }),
        'media not found',
      )
    })
  })

  describe('listItems (keyset)', () => {
    it('filters by type and paginates by id', async () => {
      const tenant = uuidv7()
      await db.insert(companies).values({ id: tenant, name: 'Paged Dairy' })
      const ids: string[] = []
      for (let i = 0; i < 3; i++) {
        const id = uuidv7()
        ids.push(id)
        await service.createItem(tenant, { id, type: 'audio', name: `clip ${i}` })
      }
      // A photo that the type filter must exclude.
      await service.createItem(tenant, { id: uuidv7(), type: 'photo' })

      const first = await queries.listItems(tenant, { type: 'audio', limit: 2 })
      expect(first.items).toHaveLength(2)
      expect(first.next_cursor).toBe(ids[1])

      const second = await queries.listItems(tenant, {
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
      await service.createItem(tenant, { id: uuidv7(), type: 'video', name: 'Milking guide' })
      await service.createItem(tenant, { id: uuidv7(), type: 'video', name: 'Cleaning guide' })
      const found = await queries.listItems(tenant, { search: 'milking' })
      expect(found.items).toHaveLength(1)
      expect(found.items[0]?.name).toBe('Milking guide')
    })
  })
})
