import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import type { FastifyInstance } from 'fastify'
import type { Response as InjectResponse } from 'light-my-request'
import type postgres from 'postgres'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createSecrets } from '../src/auth/secrets'
import { createTokenService } from '../src/auth/token-service'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { accessToken } from '../src/modules/auth/token-types'
import { companies, memberships, sessions, users } from '../src/modules/identity/schema'
import { buildApp } from '../src/server'
import { AUTH_FIXTURE, TEST_ACTIVE_KID, TEST_HASH_SECRET, TEST_JWKS } from './support/auth'
import { databaseConfigOf } from './support/database-config'
import { createFakeStorage } from './support/fake-storage'

const MB = 1024 * 1024
const TENANT = '01890000-0000-7000-8000-0000000000c9'
const ADMIN_USER = '01890000-0000-7000-8000-0000000000c1'
const DRIVER_USER = '01890000-0000-7000-8000-0000000000c2'
const SESSION_ID = '01890000-0000-7000-8000-0000000000c3'

/**
 * Full-stack coverage the service suites cannot give: the AUTHORIZATION boundary of the three upload lanes
 * (session vs company-scope vs admin role), and that the orphan cleanup wired in the services actually
 * fires through the HTTP path. The bytes never travel — the fake store's grant URL embeds the minted key,
 * so `keyFrom` recovers it and `put` simulates the client's direct PUT landing.
 */
describe('upload lanes over HTTP (authz + lifecycle)', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let app: FastifyInstance
  let storage: ReturnType<typeof createFakeStorage>
  let adminAuth: { authorization: string }
  let driverAuth: { authorization: string }
  let sessionAuth: { authorization: string }

  /** The fake grant URL is `https://fake-storage.test/put/<key>` — recover the server-minted key from it. */
  const keyFrom = (uploadUrl: string): string => uploadUrl.split('/put/')[1] as string

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    const handle = createDb(database)
    sql = handle.sql

    await handle.db.insert(companies).values({ id: TENANT, name: 'Test Dairy' })
    // country_code carries the leading '+': the profile RESPONSE encodes through `phoneValue`, whose
    // regex requires it (a bare '55' is a 500 on GET /me, exactly what this suite would otherwise miss).
    await handle.db.insert(users).values([
      { id: ADMIN_USER, name: 'Admin One', phoneCountryCode: '+55', phoneNumber: '11900000001' },
      { id: DRIVER_USER, name: 'Driver One', phoneCountryCode: '+55', phoneNumber: '11900000002' },
    ])
    await handle.db.insert(memberships).values({
      id: '01890000-0000-7000-8000-0000000000d0',
      userId: ADMIN_USER,
      companyId: TENANT,
      roles: ['admin'],
      active: true,
    })

    // A real session for the requireSession (photo) routes: insert the row hashed with the SAME pepper the
    // app authenticates with, then present the RAW token as a Bearer (how native reaches /v1/auth).
    const secrets = createSecrets(TEST_HASH_SECRET)
    const session = secrets.newSessionToken()
    await handle.db.insert(sessions).values({
      id: SESSION_ID,
      userId: ADMIN_USER,
      tokenHash: session.hash,
      expiresAt: new Date('2027-01-01T00:00:00Z'),
    })
    sessionAuth = { authorization: `Bearer ${session.token}` }

    storage = createFakeStorage()
    app = buildApp({
      db: handle.db,
      ...AUTH_FIXTURE,
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
      storage: storage.port,
    })
    await app.ready()

    // Company-scoped access tokens. requireCompanyScope reads the tenant/roles from the signature only.
    const tokens = createTokenService(TEST_JWKS, TEST_ACTIVE_KID)
    const mint = (roles: ('admin' | 'driver')[], user: string) =>
      tokens.encode(
        accessToken,
        { session_id: SESSION_ID, user_id: user, company_id: TENANT, roles },
        new Date(),
      )
    adminAuth = { authorization: `Bearer ${await mint(['admin'], ADMIN_USER)}` }
    driverAuth = { authorization: `Bearer ${await mint(['driver'], DRIVER_USER)}` }
  }, 180_000)

  afterAll(async () => {
    await app?.close()
    await sql?.end()
    await container?.stop()
  })

  const inject = (
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    opts: { headers?: { authorization: string }; payload?: Record<string, unknown> } = {},
  ): Promise<InjectResponse> =>
    app.inject({ method, url, headers: opts.headers, payload: opts.payload })

  describe('profile photo (requireSession)', () => {
    it('refuses opening the lane without a session', async () => {
      const res = await inject('POST', '/v1/auth/me/photo/uploads', {
        payload: { content_type: 'image/jpeg' },
      })
      expect(res.statusCode).toBe(401)
    })

    it('upload → complete → read, and re-upload cleans up the old object', async () => {
      const opened = await inject('POST', '/v1/auth/me/photo/uploads', {
        headers: sessionAuth,
        payload: { content_type: 'image/jpeg' },
      })
      expect(opened.statusCode).toBe(201)
      const firstKey = keyFrom(opened.json().upload_url)
      storage.put(firstKey, { size: 120_000, contentType: 'image/jpeg' })

      const completed = await inject('POST', '/v1/auth/me/photo/completion', {
        headers: sessionAuth,
      })
      expect(completed.statusCode).toBe(200)
      expect(completed.json()).toMatchObject({ photo_status: 'available' })
      expect(completed.json().photo_url).toContain(firstKey)

      const me = await inject('GET', '/v1/auth/me', { headers: sessionAuth })
      expect(me.json()).toMatchObject({ photo_status: 'available' })

      // Re-open the lane: the old object must be deleted through the HTTP path, not just in a unit test.
      const reopened = await inject('POST', '/v1/auth/me/photo/uploads', {
        headers: sessionAuth,
        payload: { content_type: 'image/jpeg' },
      })
      expect(keyFrom(reopened.json().upload_url)).not.toBe(firstKey)
      expect(storage.deletes).toContain(firstKey)

      const removed = await inject('DELETE', '/v1/auth/me/photo', { headers: sessionAuth })
      expect(removed.statusCode).toBe(204)
    })
  })

  describe('company logo (requireCompanyScope + admin)', () => {
    it('refuses opening the lane without a token', async () => {
      const res = await inject('POST', '/v1/companies/current/logo/uploads', {
        payload: { content_type: 'image/png' },
      })
      expect(res.statusCode).toBe(401)
    })

    it('refuses a non-admin member (driver)', async () => {
      const res = await inject('POST', '/v1/companies/current/logo/uploads', {
        headers: driverAuth,
        payload: { content_type: 'image/png' },
      })
      expect(res.statusCode).toBe(403)
      expect(res.json()).toMatchObject({ code: 'role required' })
    })

    it('admin upload → complete → read serves the presigned logo', async () => {
      const opened = await inject('POST', '/v1/companies/current/logo/uploads', {
        headers: adminAuth,
        payload: { content_type: 'image/png' },
      })
      expect(opened.statusCode).toBe(201)
      const key = keyFrom(opened.json().upload_url)
      storage.put(key, { size: 40_000, contentType: 'image/png' })

      const completed = await inject('POST', '/v1/companies/current/logo/completion', {
        headers: adminAuth,
      })
      expect(completed.statusCode).toBe(200)
      expect(completed.json()).toMatchObject({ logo_status: 'available' })

      const detail = await inject('GET', '/v1/companies/current', { headers: adminAuth })
      expect(detail.json().logo_url).toContain(key)
    })
  })

  describe('media library (requireCompanyScope; create/upload member, list admin)', () => {
    it('refuses listing without a token', async () => {
      const res = await inject('GET', '/v1/media/assets')
      expect(res.statusCode).toBe(401)
    })

    it('refuses a non-admin member listing the library', async () => {
      const res = await inject('GET', '/v1/media/assets', { headers: driverAuth })
      expect(res.statusCode).toBe(403)
      expect(res.json()).toMatchObject({ code: 'role required' })
    })

    it('a member registers an asset and completes its upload', async () => {
      const id = uuidv7()
      const created = await inject('POST', '/v1/media/assets', {
        headers: driverAuth,
        payload: { id, type: 'photo' },
      })
      expect(created.statusCode).toBe(201)

      const opened = await inject('POST', `/v1/media/assets/${id}/uploads`, {
        headers: driverAuth,
        payload: { content_type: 'image/jpeg', size: 2 * MB },
      })
      expect(opened.statusCode).toBe(201)
      const key = keyFrom(opened.json().url)
      storage.put(key, { size: 2 * MB, contentType: 'image/jpeg' })

      const completed = await inject('POST', `/v1/media/assets/${id}/completion`, {
        headers: driverAuth,
      })
      expect(completed.statusCode).toBe(200)
      expect(completed.json()).toMatchObject({ media_id: id, status: 'available' })
    })
  })
})
