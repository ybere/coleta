import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import type { FastifyInstance } from 'fastify'
import type postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { DEV_OTP_CODE, devAuthModule } from '../src/modules/auth/dev'
import { createDevMessaging } from '../src/modules/messaging/dev-stub'
import { buildApp } from '../src/server'
import { AUTH_FIXTURE } from './support/auth'
import { databaseConfigOf } from './support/database-config'

const PHONE = { country_code: '+55', number: '11987654321' }
const OTHER_PHONE = { country_code: '+55', number: '11987654322' }

// Distinct command ids (valid UUIDv7: version nibble 7, variant 8-b).

/**
 * The swap seam: buildApp mounts whatever auth module it is given, and the dev module is a drop-in
 * for the production one. This is the only suite that exercises the master code through HTTP.
 */
describe('the dev auth module', () => {
  let container: StartedPostgreSqlContainer
  let sql: ReturnType<typeof postgres>
  let devApp: FastifyInstance
  let prodApp: FastifyInstance

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start()
    const database = databaseConfigOf(container)
    await runMigrations(database)
    const handle = createDb(database)
    sql = handle.sql

    const base = {
      db: handle.db,
      ...AUTH_FIXTURE,
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
      messaging: createDevMessaging(() => {}),
    }
    devApp = buildApp({ ...base, auth: devAuthModule })
    // No `auth` option: the default is the production module, master code off.
    prodApp = buildApp(base)
    await devApp.ready()
    await prodApp.ready()
  }, 180_000)

  afterAll(async () => {
    await devApp?.close()
    await prodApp?.close()
    await sql?.end()
    await container?.stop()
  })

  const signIn = (app: FastifyInstance, phone: typeof PHONE) =>
    app.inject({ method: 'POST', url: '/v1/auth/otp', payload: { phone } }).then(() =>
      app.inject({
        method: 'POST',
        url: '/v1/auth/otp/confirm',
        payload: { phone, code: DEV_OTP_CODE },
        headers: { 'x-client-type': 'native' },
      }),
    )

  it('signs in with the master code end-to-end', async () => {
    const res = await signIn(devApp, PHONE)
    // 201: confirming the code CREATES a session, and the session is what now exists.
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ session_token: expect.any(String), companies: [] })
  })

  it('the default (production) module refuses the master code', async () => {
    const res = await signIn(prodApp, OTHER_PHONE)
    expect(res.statusCode).toBe(401)
    expect(res.json()).toMatchObject({ code: 'invalid code' })
  })
})
