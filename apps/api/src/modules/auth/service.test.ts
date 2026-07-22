import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TEST_ACTIVE_KID, TEST_HASH_SECRET, TEST_JWKS } from '../../../test/support/auth'
import { databaseConfigOf } from '../../../test/support/database-config'
import { createSecrets } from '../../auth/secrets'
import { createTokenService } from '../../auth/token-service'
import { createDb } from '../../db/client'
import { runMigrations } from '../../db/migrate'
import { companies, invites, memberships, otpCodes, sessions, users } from '../identity/schema'
import { createDevMessaging } from '../messaging/dev-stub'
import { DEV_OTP_CODE } from './dev'
import { createAuthService } from './service'
import { accessToken } from './token-types'

const tokens = createTokenService(TEST_JWKS, TEST_ACTIVE_KID)
const secrets = createSecrets(TEST_HASH_SECRET)
const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const PHONE = { country_code: '+55', number: '11987654321' }
const NOW = new Date('2026-07-12T12:00:00Z')
const id = (suffix: string) => `01890a5d-ac96-774b-bcce-b302099a${suffix}`

let container: StartedPostgreSqlContainer
let db: ReturnType<typeof createDb>['db']
let close: () => Promise<void>
let logged: string[]

/** Builds the service with the clock frozen wherever the test needs it. Production semantics: no dev code. */
const serviceAt = (now: Date) =>
  createAuthService({
    db,
    tokens,
    secrets,
    messaging: createDevMessaging((m) => logged.push(m)),
    devOtpCode: null,
    now: () => now,
  })

/** The dev wiring `start()` uses outside production: the master code confirms alongside the real one. */
const devServiceAt = (now: Date) =>
  createAuthService({
    db,
    tokens,
    secrets,
    messaging: createDevMessaging((m) => logged.push(m)),
    devOtpCode: DEV_OTP_CODE,
    now: () => now,
  })

/** The dev stub logs `code=NNNNNN`; that is how a test signs in, exactly as a developer does. */
const lastCode = (): string => {
  const match = logged.at(-1)?.match(/code=(\d{6})/)
  if (!match) throw new Error(`no OTP code in the log: ${logged.at(-1)}`)
  return match[1]!
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start()
  const config = databaseConfigOf(container)
  await runMigrations(config)
  const created = createDb(config)
  db = created.db
  close = created.close
}, 120_000)

afterAll(async () => {
  await close?.()
  await container?.stop()
})

beforeEach(async () => {
  logged = []
  await db.delete(otpCodes)
  // sessions references users — it MUST be cleared before them or the FK fails the whole suite.
  await db.delete(sessions)
  await db.delete(memberships)
  await db.delete(invites)
  await db.delete(users)
  await db.delete(companies)
  await db.insert(companies).values({ id: COMPANY, name: 'Laticínio Boa Vista' })
})

/** Asserts that a call refused with the given problem code. Refusals are exceptions now (ADR-0008). */
const expectRefusal = async (action: Promise<unknown>, code: string) => {
  await expect(action).rejects.toMatchObject({ name: 'DomainError', code })
}

describe('requestOtp', () => {
  it('delivers a 6-digit code', async () => {
    await serviceAt(NOW).requestOtp(PHONE, '10.0.0.1')
    expect(lastCode()).toMatch(/^\d{6}$/)
  })

  it('refuses a resend inside the cooldown', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    await expectRefusal(svc.requestOtp(PHONE, '10.0.0.1'), 'cooldown')
  })

  it('allows a resend once the cooldown has passed', async () => {
    await serviceAt(NOW).requestOtp(PHONE, '10.0.0.1')
    const later = new Date(NOW.getTime() + 61_000)
    await serviceAt(later).requestOtp(PHONE, '10.0.0.1')
    expect(logged).toHaveLength(2)
  })

  it('answers the cooldown to an immediate retry — and sends no second code', async () => {
    // The row id used to come from the client, so a retried command recognised itself as a
    // duplicate. A POST that dispatches a message is not idempotent: the honest answer to a retry
    // is the cooldown (429), and either way exactly one message goes out.
    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    await expectRefusal(svc.requestOtp(PHONE, '10.0.0.1'), 'cooldown')
    expect(logged).toHaveLength(1)
  })

  it('refuses with messaging_unavailable when no port is wired — and generates NO code', async () => {
    // Production runs with messaging: null until the provider slice lands. No code may be created,
    // and none may be logged (ADR-0006: the OTP-in-the-log stub must not exist in production).
    const svc = createAuthService({
      db,
      tokens,
      secrets,
      messaging: null,
      devOtpCode: null,
      now: () => NOW,
    })
    await expectRefusal(svc.requestOtp(PHONE, '10.0.0.1'), 'messaging_unavailable')
    expect(await db.select().from(otpCodes)).toHaveLength(0)
  })

  it('caps sends per hour even from different IPs — the phone is the scope', async () => {
    for (let i = 0; i < 5; i++) {
      const at = new Date(NOW.getTime() + i * 61_000)
      await serviceAt(at).requestOtp(PHONE, `10.0.0.${i}`)
    }
    const sixth = new Date(NOW.getTime() + 5 * 61_000)
    await expectRefusal(serviceAt(sixth).requestOtp(PHONE, '10.0.0.9'), 'hourly-cap')
  })

  it('caps sends per IP even across different phones', async () => {
    for (let i = 0; i < 5; i++) {
      const at = new Date(NOW.getTime() + i * 61_000)
      const phone = { country_code: '+55', number: `1198765432${i}` }
      await serviceAt(at).requestOtp(phone, '10.0.0.1')
    }
    const sixth = new Date(NOW.getTime() + 5 * 61_000)
    const other = { country_code: '+55', number: '11999999999' }
    await expectRefusal(serviceAt(sixth).requestOtp(other, '10.0.0.1'), 'hourly-cap')
  })
})

describe('confirmOtp', () => {
  it('creates the user on first login and returns a session with zero companies', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    const result = await svc.confirmOtp(PHONE, lastCode(), {})

    expect(result.session_token).toBeTruthy()
    expect(result.companies).toEqual([])
  })

  it('reuses the existing user on a later login — the phone is a credential, not an identity', async () => {
    const first = serviceAt(NOW)
    await first.requestOtp(PHONE, '10.0.0.1')
    await first.confirmOtp(PHONE, lastCode(), {})

    const later = new Date(NOW.getTime() + 3_600_000)
    const second = serviceAt(later)
    await second.requestOtp(PHONE, '10.0.0.1')
    await second.confirmOtp(PHONE, lastCode(), {})

    const rows = await db.select().from(users)
    expect(rows).toHaveLength(1)
  })

  it('converts a pending invite into a membership on the first login', async () => {
    await db.insert(invites).values({
      id: id('8001'),
      companyId: COMPANY,
      phoneCountryCode: PHONE.country_code,
      phoneNumber: PHONE.number,
      name: 'Ana',
      roles: ['driver'],
      tokenHash: 'invite-token-hash',
      expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    })

    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    const result = await svc.confirmOtp(PHONE, lastCode(), {})

    expect(result.companies).toHaveLength(1)
    expect(result.companies[0]).toMatchObject({ company_id: COMPANY, roles: ['driver'] })

    const [invite] = await db.select().from(invites)
    expect(invite!.status).toBe('accepted')
  })

  it('does not convert an EXPIRED invite', async () => {
    await db.insert(invites).values({
      id: id('8002'),
      companyId: COMPANY,
      phoneCountryCode: PHONE.country_code,
      phoneNumber: PHONE.number,
      roles: ['driver'],
      tokenHash: 'stale-token-hash',
      expiresAt: new Date(NOW.getTime() - 1000),
    })

    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    const result = await svc.confirmOtp(PHONE, lastCode(), {})

    expect(result.companies).toEqual([])
  })

  it('re-invites a deactivated member: conversion REACTIVATES the membership with the invite roles', async () => {
    // The admin's natural path to restore access is a new invite. If conversion were an
    // insert-or-nothing, the invite would flip to accepted while the membership stayed inactive —
    // "accepted" on screen, no access in practice.
    const first = serviceAt(NOW)
    await first.requestOtp(PHONE, '10.0.0.1')
    await first.confirmOtp(PHONE, lastCode(), {})
    const [user] = await db.select().from(users)
    await db.insert(memberships).values({
      id: id('7005'),
      userId: user!.id,
      companyId: COMPANY,
      roles: ['driver'],
      active: false,
    })
    await db.insert(invites).values({
      id: id('8003'),
      companyId: COMPANY,
      phoneCountryCode: PHONE.country_code,
      phoneNumber: PHONE.number,
      roles: ['admin'],
      tokenHash: 'reinvite-hash',
      expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    })

    const later = serviceAt(new Date(NOW.getTime() + 3_600_000))
    await later.requestOtp(PHONE, '10.0.0.1')
    const result = await later.confirmOtp(PHONE, lastCode(), {})

    expect(result.companies).toHaveLength(1)
    expect(result.companies[0]).toMatchObject({ company_id: COMPANY, roles: ['admin'] })
  })

  it('refuses a wrong code and counts the attempt', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    await expectRefusal(svc.confirmOtp(PHONE, '999999', {}), 'invalid code')
  })

  it('locks the code after 5 wrong attempts', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    const code = lastCode()
    for (let i = 0; i < 5; i++) {
      await expectRefusal(svc.confirmOtp(PHONE, '999999', {}), 'invalid code')
    }

    await expectRefusal(svc.confirmOtp(PHONE, code, {}), 'too-many-attempts')
  })

  it('refuses an expired code', async () => {
    await serviceAt(NOW).requestOtp(PHONE, '10.0.0.1')
    const code = lastCode()
    const tooLate = new Date(NOW.getTime() + 11 * 60_000)
    await expectRefusal(serviceAt(tooLate).confirmOtp(PHONE, code, {}), 'expired')
  })

  it('consumes the code — it cannot be replayed', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    const code = lastCode()
    await svc.confirmOtp(PHONE, code, {})
    await expectRefusal(svc.confirmOtp(PHONE, code, {}), 'consumed')
  })
})

describe('confirmOtp with the dev master code', () => {
  it('accepts the master code after a real request-otp, consuming the row like any success', async () => {
    const svc = devServiceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')

    const result = await svc.confirmOtp(PHONE, DEV_OTP_CODE, {})
    expect(result.session_token).toBeTruthy()

    await expectRefusal(svc.confirmOtp(PHONE, DEV_OTP_CODE, {}), 'consumed')
  })

  it('still accepts the real delivered code — the master code is an addition, not a replacement', async () => {
    const svc = devServiceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    expect((await svc.confirmOtp(PHONE, lastCode(), {})).session_token).toBeTruthy()
  })

  it('refuses the master code when no code was requested — POST /otp is still the front door', async () => {
    await expectRefusal(devServiceAt(NOW).confirmOtp(PHONE, DEV_OTP_CODE, {}), 'invalid code')
  })

  it('refuses the master code on an expired row — the gates run before the comparison', async () => {
    await devServiceAt(NOW).requestOtp(PHONE, '10.0.0.1')
    const tooLate = new Date(NOW.getTime() + 11 * 60_000)
    await expectRefusal(devServiceAt(tooLate).confirmOtp(PHONE, DEV_OTP_CODE, {}), 'expired')
  })

  it('refuses the master code when devOtpCode is null — the production wiring — and counts the attempt', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')

    await expectRefusal(svc.confirmOtp(PHONE, DEV_OTP_CODE, {}), 'invalid code')

    const [row] = await db.select().from(otpCodes)
    expect(row!.attempts).toBe(1)
  })
})

describe('issueAccessToken', () => {
  const signIn = async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(PHONE, '10.0.0.1')
    return svc.confirmOtp(PHONE, lastCode(), {})
  }

  it("mints a token scoped to the company, carrying that company's roles", async () => {
    const { session_token } = await signIn()
    const [user] = await db.select().from(users)
    await db
      .insert(memberships)
      .values({ id: id('7001'), userId: user!.id, companyId: COMPANY, roles: ['admin', 'driver'] })

    const result = await serviceAt(NOW).issueAccessToken(session_token!, COMPANY)

    const claims = await tokens.decode(accessToken, result.access_token, NOW)
    expect(claims).toMatchObject({ company_id: COMPANY, roles: ['admin', 'driver'] })
  })

  it('refuses a company the user has no membership in', async () => {
    const { session_token } = await signIn()
    const other = id('6001')
    await db.insert(companies).values({ id: other, name: 'Someone Else' })

    await expectRefusal(
      serviceAt(NOW).issueAccessToken(session_token!, other),
      'no membership in this company',
    )
  })

  it('refuses a company where the membership is INACTIVE', async () => {
    const { session_token } = await signIn()
    const [user] = await db.select().from(users)
    await db.insert(memberships).values({
      id: id('7002'),
      userId: user!.id,
      companyId: COMPANY,
      roles: ['driver'],
      active: false,
    })

    await expectRefusal(
      serviceAt(NOW).issueAccessToken(session_token!, COMPANY),
      'no membership in this company',
    )
  })

  it('refuses to mint from a REVOKED session — this is the point of checking at refresh', async () => {
    const { session_token } = await signIn()
    const [user] = await db.select().from(users)
    await db
      .insert(memberships)
      .values({ id: id('7003'), userId: user!.id, companyId: COMPANY, roles: ['admin'] })

    await serviceAt(NOW).endSession(session_token!, 'current')

    await expectRefusal(
      serviceAt(NOW).issueAccessToken(session_token!, COMPANY),
      'invalid or expired session',
    )
  })

  it('issueAccessTokenForSession mints from a resolved session id — the guard path', async () => {
    // The routes never see the raw cookie token; the guard resolves it to a session id first.
    await signIn()
    const [user] = await db.select().from(users)
    await db
      .insert(memberships)
      .values({ id: id('7004'), userId: user!.id, companyId: COMPANY, roles: ['admin'] })
    const [session] = await db.select().from(sessions)

    const result = await serviceAt(NOW).issueAccessTokenForSession(session!.id, COMPANY)
    const claims = await tokens.decode(accessToken, result.access_token, NOW)
    expect(claims).toMatchObject({ session_id: session!.id, company_id: COMPANY })
  })

  it('endSessionById revokes by session id — minting afterwards fails', async () => {
    await signIn()
    const [user] = await db.select().from(users)
    await db
      .insert(memberships)
      .values({ id: id('7006'), userId: user!.id, companyId: COMPANY, roles: ['admin'] })
    const [session] = await db.select().from(sessions)

    await serviceAt(NOW).endSessionById(session!.id, session!.userId, 'current')

    await expectRefusal(
      serviceAt(NOW).issueAccessTokenForSession(session!.id, COMPANY),
      'invalid or expired session',
    )
  })
})
