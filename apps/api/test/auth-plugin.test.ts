import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createSecrets } from '../src/auth/secrets'
import { createTokenService } from '../src/auth/token-service'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { accessToken } from '../src/modules/auth/token-types'
import { companies, memberships, sessions, users } from '../src/modules/identity/schema'
import { buildApp } from '../src/server'
import {
  AUTH_FIXTURE,
  K2,
  ROTATED_KID,
  TEST_ACTIVE_KID,
  TEST_HASH_SECRET,
  TEST_JWKS,
} from './support/auth'
import { databaseConfigOf } from './support/database-config'

const tokens = createTokenService(TEST_JWKS, TEST_ACTIVE_KID)
const secrets = createSecrets(TEST_HASH_SECRET)

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const OTHER_COMPANY = '01890a5d-ac96-774b-bcce-b302099a8002'
const USER = '01890a5d-ac96-774b-bcce-b302099a8003'
const MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8004'
const SESSION = '01890a5d-ac96-774b-bcce-b302099a8005'
const REVOKED_SESSION = '01890a5d-ac96-774b-bcce-b302099a8006'

let container: StartedPostgreSqlContainer
let app: ReturnType<typeof buildApp>
// Hoisted so the rotation tests can build a second app against the same database.
let db: ReturnType<typeof createDb>['db']
let close: () => Promise<void>
let sessionToken: string
let revokedToken: string

const inNinetyDays = new Date(Date.now() + 90 * 86_400_000)

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start()
  const config = databaseConfigOf(container)
  await runMigrations(config)
  const created = createDb(config)
  close = created.close
  db = created.db

  await db.insert(companies).values([
    { id: COMPANY, name: 'Test Dairy' },
    { id: OTHER_COMPANY, name: 'Rival Dairy' },
  ])
  await db.insert(users).values({
    id: USER,
    name: 'Ana',
    phoneCountryCode: '+55',
    phoneNumber: '11987654321',
  })
  // The user is a member of COMPANY and of nothing else — which is what the isolation test leans on.
  await db
    .insert(memberships)
    .values({ id: MEMBERSHIP, userId: USER, companyId: COMPANY, roles: ['admin'] })

  const live = secrets.newSessionToken()
  sessionToken = live.token
  await db
    .insert(sessions)
    .values({ id: SESSION, userId: USER, tokenHash: live.hash, expiresAt: inNinetyDays })

  const dead = secrets.newSessionToken()
  revokedToken = dead.token
  await db.insert(sessions).values({
    id: REVOKED_SESSION,
    userId: USER,
    tokenHash: dead.hash,
    expiresAt: inNinetyDays,
    revokedAt: new Date(),
  })

  app = buildApp({
    db,
    ...AUTH_FIXTURE,
    cookieSecure: false,
    corsOrigins: ['http://localhost:5173'],
  })
  await app.ready()
}, 120_000)

afterAll(async () => {
  await app?.close()
  await close?.()
  await container?.stop()
})

describe('requireSession', () => {
  it('accepts the session token in the Authorization header (native)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/my-companies',
      headers: { authorization: `Bearer ${sessionToken}` },
    })
    expect(res.statusCode).toBe(200)
  })

  it('accepts the session token in the cookie (web)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/my-companies',
      cookies: { coleta_session: sessionToken },
    })
    expect(res.statusCode).toBe(200)
  })

  it('rejects a revoked session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/my-companies',
      headers: { authorization: `Bearer ${revokedToken}` },
    })
    expect(res.statusCode).toBe(401)
  })

  it('rejects no credential at all', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/auth/my-companies' })
    expect(res.statusCode).toBe(401)
  })

  it('refuses an ACCESS token where a session is required', async () => {
    const access = await tokens.encode(
      accessToken,
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['admin'] },
      new Date(),
    )
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/my-companies',
      headers: { authorization: `Bearer ${access}` },
    })
    expect(res.statusCode).toBe(401)
  })
})

describe('requireCompanyScope', () => {
  it('accepts a valid access token and scopes the request to its company', async () => {
    const access = await tokens.encode(
      accessToken,
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['admin'] },
      new Date(),
    )
    const res = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${access}` },
    })
    expect(res.statusCode).toBe(200)
  })

  it('refuses a SESSION token where an access token is required', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${sessionToken}` },
    })
    expect(res.statusCode).toBe(401)
  })

  it('rejects an expired access token', async () => {
    const longAgo = new Date(Date.now() - 3_600_000)
    const stale = await tokens.encode(
      accessToken,
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['admin'] },
      longAgo,
    )
    const res = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${stale}` },
    })
    expect(res.statusCode).toBe(401)
  })

  it('rejects a command from a driver on an admin-only route', async () => {
    const access = await tokens.encode(
      accessToken,
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['driver'] },
      new Date(),
    )
    const res = await app.inject({
      method: 'POST',
      url: '/v1/catalog/create-locality',
      headers: { authorization: `Bearer ${access}` },
      payload: { id: '01890a5d-ac96-774b-bcce-b302099a8099', name: 'Sítio' },
    })
    expect(res.statusCode).toBe(403)
  })
})

describe('tenant isolation', () => {
  /**
   * The tenant comes from the TOKEN. A locality created under one company must be invisible to a token
   * scoped to another — and, crucially, the caller cannot widen its own scope, because there is nowhere
   * in the request to say which company it is acting in.
   */
  it("a token for company A cannot see company B's catalog", async () => {
    const LOCALITY = '01890a5d-ac96-774b-bcce-b302099a8100'

    const tokenA = await tokens.encode(
      accessToken,
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['admin'] },
      new Date(),
    )
    const created = await app.inject({
      method: 'POST',
      url: '/v1/catalog/create-locality',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { id: LOCALITY, name: 'Sítio Boa Vista' },
    })
    expect(created.json()).toMatchObject({ status: 'accepted' })

    const seenByA = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${tokenA}` },
    })
    expect(seenByA.json().items).toHaveLength(1)

    // Same user, same session — but a token minted for the OTHER company.
    const tokenB = await tokens.encode(
      accessToken,
      { session_id: SESSION, user_id: USER, company_id: OTHER_COMPANY, roles: ['admin'] },
      new Date(),
    )
    const seenByB = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${tokenB}` },
    })
    expect(seenByB.json().items).toHaveLength(0)

    const detail = await app.inject({
      method: 'GET',
      url: `/v1/catalog/locality?locality_id=${LOCALITY}`,
      headers: { authorization: `Bearer ${tokenB}` },
    })
    expect(detail.statusCode).toBe(404)
  })
})

/**
 * The reason every token names its key. Rotation must not log anyone out: for the fifteen minutes an
 * access token lives, the API has to keep honouring tokens signed by the key it just stopped signing with.
 */
describe('key rotation', () => {
  const claims = {
    session_id: SESSION,
    user_id: USER,
    company_id: COMPANY,
    roles: ['admin' as const],
  }

  it('still accepts a token signed by the previous key after the active one moves', async () => {
    const signedByOldKey = await tokens.encode(accessToken, claims, new Date())

    const rotated = buildApp({
      db,
      ...AUTH_FIXTURE,
      activeKid: ROTATED_KID,
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
    })
    await rotated.ready()

    const res = await rotated.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${signedByOldKey}` },
    })
    expect(res.statusCode).toBe(200)
    await rotated.close()
  })

  it('rejects a token once its key is dropped from the set', async () => {
    const signedByOldKey = await tokens.encode(accessToken, claims, new Date())

    // The third step of a rotation: the retired key is removed, and its tokens die with it.
    const retired = buildApp({
      db,
      ...AUTH_FIXTURE,
      jwtKeys: { keys: [K2] },
      activeKid: ROTATED_KID,
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
    })
    await retired.ready()

    const res = await retired.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${signedByOldKey}` },
    })
    expect(res.statusCode).toBe(401)
    await retired.close()
  })
})
