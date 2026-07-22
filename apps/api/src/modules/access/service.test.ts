import type { MemberSummary } from '@coleta/contracts'
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TEST_HASH_SECRET } from '../../../test/support/auth'
import { databaseConfigOf } from '../../../test/support/database-config'
import { createSecrets } from '../../auth/secrets'
import { createDb } from '../../db/client'
import { runMigrations } from '../../db/migrate'
import { companies, invites, memberships, users } from '../identity/schema'
import { createDevMessaging } from '../messaging/dev-stub'
import { type AccessQueries, accessQueries } from './queries'
import { createAccessService } from './service'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const OTHER_COMPANY = '01890a5d-ac96-774b-bcce-b302099a8002'
const ADMIN_USER = '01890a5d-ac96-774b-bcce-b302099a8010'
const DRIVER_USER = '01890a5d-ac96-774b-bcce-b302099a8011'
const ADMIN_MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8020'
const DRIVER_MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8021'
const NOW = new Date('2026-07-12T12:00:00Z')
const PHONE = { country_code: '+55', number: '11900000001' }
const id = (s: string) => `01890a5d-ac96-774b-bcce-b302099a${s}`

let container: StartedPostgreSqlContainer
let db: ReturnType<typeof createDb>['db']
let close: () => Promise<void>
let logged: string[]

const secrets = createSecrets(TEST_HASH_SECRET)

const service = (at: Date = NOW) =>
  createAccessService({
    db,
    secrets,
    messaging: createDevMessaging((m) => logged.push(m)),
    now: () => at,
  })

/** The dev stub logs `token=...` for invites; the message is the ONLY place the plaintext exists. */
const lastToken = (): string => {
  const token = logged.at(-1)?.match(/token=([\w-]+)/)?.[1]
  if (!token) throw new Error(`no invite token in the log: ${logged.at(-1)}`)
  return token
}

/** The single invite row the tests seed — throws if the expected row is absent (never undefined). */
const onlyInvite = async () => {
  const rows = await db.select().from(invites)
  const invite = rows[0]
  if (!invite) throw new Error('expected exactly one invite row')
  return invite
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
  await db.delete(memberships)
  await db.delete(invites)
  await db.delete(users)
  await db.delete(companies)
  await db.insert(companies).values([
    { id: COMPANY, name: 'Laticínio Boa Vista' },
    { id: OTHER_COMPANY, name: 'Rival Dairy' },
  ])
  await db.insert(users).values([
    { id: ADMIN_USER, name: 'Ana', phoneCountryCode: '+55', phoneNumber: '11911111111' },
    { id: DRIVER_USER, name: 'Bruno', phoneCountryCode: '+55', phoneNumber: '11922222222' },
  ])
  await db.insert(memberships).values([
    { id: ADMIN_MEMBERSHIP, userId: ADMIN_USER, companyId: COMPANY, roles: ['admin'] },
    { id: DRIVER_MEMBERSHIP, userId: DRIVER_USER, companyId: COMPANY, roles: ['driver'] },
  ])
})

describe('the company is never left without an admin', () => {
  it('rejects removing the admin role from the only admin', async () => {
    const result = await service().setRoles(COMPANY, {
      id: id('9001'),
      membership_id: ADMIN_MEMBERSHIP,
      roles: ['driver'],
    })
    expect(result).toMatchObject({
      status: 'rejected',
      reason: 'the company would be left without an admin',
    })
  })

  it('rejects deactivating the only admin', async () => {
    const result = await service().setMembershipStatus(COMPANY, {
      id: id('9002'),
      membership_id: ADMIN_MEMBERSHIP,
      active: false,
    })
    expect(result).toMatchObject({ status: 'rejected' })
  })

  it('allows it once a second admin exists', async () => {
    await service().setRoles(COMPANY, {
      id: id('9003'),
      membership_id: DRIVER_MEMBERSHIP,
      roles: ['admin'],
    })
    const result = await service().setRoles(COMPANY, {
      id: id('9004'),
      membership_id: ADMIN_MEMBERSHIP,
      roles: ['driver'],
    })
    expect(result.status).toBe('accepted')
  })

  it('does not count an admin from ANOTHER company', async () => {
    await db.insert(memberships).values({
      id: id('8030'),
      userId: DRIVER_USER,
      companyId: OTHER_COMPANY,
      roles: ['admin'],
    })
    const result = await service().setRoles(COMPANY, {
      id: id('9005'),
      membership_id: ADMIN_MEMBERSHIP,
      roles: ['driver'],
    })
    expect(result).toMatchObject({ status: 'rejected' })
  })
})

describe('createInvite', () => {
  it('creates a pending invite and delivers it', async () => {
    const result = await service().createInvite(COMPANY, {
      id: id('9010'),
      phone: PHONE,
      name: 'Carla',
      roles: ['driver'],
    })
    expect(result.status).toBe('accepted')
    const invite = await onlyInvite()
    expect(invite.status).toBe('pending')
    expect(logged.at(-1)).toContain('template=invite')
  })

  it('hard-rejects a phone that is already an active member', async () => {
    const result = await service().createInvite(COMPANY, {
      id: id('9011'),
      phone: { country_code: '+55', number: '11922222222' },
      roles: ['driver'],
    })
    expect(result).toMatchObject({ status: 'rejected', reason: 'already a member' })
  })

  it('hard-rejects a phone that already has a pending invite', async () => {
    await service().createInvite(COMPANY, { id: id('9012'), phone: PHONE, roles: ['driver'] })
    const again = await service().createInvite(COMPANY, {
      id: id('9013'),
      phone: PHONE,
      roles: ['admin'],
    })
    expect(again).toMatchObject({ status: 'rejected', reason: 'already invited' })
  })

  it('allows inviting a phone that is a member of a DIFFERENT company', async () => {
    await db.insert(memberships).values({
      id: id('8031'),
      userId: DRIVER_USER,
      companyId: OTHER_COMPANY,
      roles: ['driver'],
    })
    const result = await service().createInvite(OTHER_COMPANY, {
      id: id('9014'),
      phone: PHONE,
      roles: ['driver'],
    })
    expect(result.status).toBe('accepted')
  })

  it('is idempotent on the command id', async () => {
    await service().createInvite(COMPANY, { id: id('9015'), phone: PHONE, roles: ['driver'] })
    const replay = await service().createInvite(COMPANY, {
      id: id('9015'),
      phone: PHONE,
      roles: ['driver'],
    })
    expect(replay.status).toBe('duplicate')
  })

  it('stores the invite token HASHED — the message carries the only plaintext', async () => {
    await service().createInvite(COMPANY, { id: id('9016'), phone: PHONE, roles: ['driver'] })
    const invite = await onlyInvite()
    const token = lastToken()
    // A database dump must never contain a usable deep link.
    expect(invite.tokenHash).toBe(secrets.hashToken(token))
    expect(invite.tokenHash).not.toBe(token)
  })

  it('re-inviting after expiry retires the stale invite and creates a live one', async () => {
    await service().createInvite(COMPANY, { id: id('9017'), phone: PHONE, roles: ['driver'] })

    // 8 days later the first invite has outlived its 7-day TTL but is still marked 'pending'.
    const eightDaysLater = new Date(NOW.getTime() + 8 * 86_400_000)
    const result = await service(eightDaysLater).createInvite(COMPANY, {
      id: id('9018'),
      phone: PHONE,
      roles: ['driver'],
    })

    expect(result.status).toBe('accepted')
    const rows = await db.select().from(invites)
    expect(rows.find((i) => i.id === id('9017'))?.status).toBe('expired')
    expect(rows.find((i) => i.id === id('9018'))?.status).toBe('pending')
  })
})

describe('resendInvite', () => {
  it('re-delivers a pending invite, leaving it pending', async () => {
    await service().createInvite(COMPANY, { id: id('9020'), phone: PHONE, roles: ['driver'] })
    const invite = await onlyInvite()

    const result = await service().resendInvite(COMPANY, { id: id('9021'), invite_id: invite.id })
    expect(result.status).toBe('accepted')

    const after = await onlyInvite()
    expect(after.status).toBe('pending')
  })

  it('rejects resending an invite from another company — the tenant comes from the token', async () => {
    await service().createInvite(COMPANY, { id: id('9022'), phone: PHONE, roles: ['driver'] })
    const invite = await onlyInvite()

    const result = await service().resendInvite(OTHER_COMPANY, {
      id: id('9023'),
      invite_id: invite.id,
    })
    expect(result).toMatchObject({ status: 'rejected' })
  })

  it('a resend MINTS a new token but reuses the SAME requester_key — one logical delivery', async () => {
    await service().createInvite(COMPANY, { id: id('9024'), phone: PHONE, roles: ['driver'] })
    const firstToken = lastToken()
    const firstKey = logged.at(-1)?.match(/key=(\S+)/)?.[1]

    const invite = await onlyInvite()
    await service().resendInvite(COMPANY, { id: id('9025'), invite_id: invite.id })
    const secondToken = lastToken()
    const secondKey = logged.at(-1)?.match(/key=(\S+)/)?.[1]

    // The key is the STABLE identity of the delivery (the invite id, never a command id) — the
    // future deliveries table dedupes creation by it and counts this dispatch as attempts++.
    expect(secondKey).toBe(firstKey)
    // The stored hash cannot be re-read into a link, so a resend rotates the credential: the old
    // message stops working the moment the new one is sent.
    expect(secondToken).not.toBe(firstToken)
    const after = await onlyInvite()
    expect(after.tokenHash).toBe(secrets.hashToken(secondToken))
  })
})

describe('setMembershipStatus', () => {
  it('is a soft delete — the row survives, deactivated', async () => {
    await service().setRoles(COMPANY, {
      id: id('9030'),
      membership_id: DRIVER_MEMBERSHIP,
      roles: ['admin'],
    })
    const result = await service().setMembershipStatus(COMPANY, {
      id: id('9031'),
      membership_id: ADMIN_MEMBERSHIP,
      active: false,
    })
    expect(result.status).toBe('accepted')

    const rows = await db.select().from(memberships)
    expect(rows).toHaveLength(2)
    expect(rows.find((m) => m.id === ADMIN_MEMBERSHIP)?.active).toBe(false)
  })

  it('refuses to touch a membership of another company', async () => {
    const result = await service().setMembershipStatus(OTHER_COMPANY, {
      id: id('9032'),
      membership_id: DRIVER_MEMBERSHIP,
      active: false,
    })
    expect(result).toMatchObject({ status: 'rejected', reason: 'membership not found' })
  })
})

describe('members query — the role filter spans the whole roster, invites included', () => {
  const queries = () => accessQueries(db, () => NOW)

  /** A pending, admin-only invite alongside the seeded admin (Ana) and driver (Bruno) members. */
  const seedAdminInvite = () =>
    db.insert(invites).values({
      id: id('8040'),
      companyId: COMPANY,
      phoneCountryCode: '+55',
      phoneNumber: '11933333333',
      name: 'Diana',
      roles: ['admin'],
      status: 'pending',
      tokenHash: 'hash-diana-invite',
      expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    })

  it("role='driver' returns the driver member and NOT the admin-only invite", async () => {
    await seedAdminInvite()
    const result = await queries().members(COMPANY, { role: 'driver' })
    expect(result.items.some((i) => i.type === 'invite')).toBe(false)
    expect(
      result.items.some((i) => i.type === 'membership' && i.membership_id === DRIVER_MEMBERSHIP),
    ).toBe(true)
  })

  it("role='admin' returns the admin-only invite and NOT the driver member", async () => {
    await seedAdminInvite()
    const result = await queries().members(COMPANY, { role: 'admin' })
    expect(result.items.some((i) => i.type === 'invite' && i.invite_id === id('8040'))).toBe(true)
    expect(
      result.items.some((i) => i.type === 'membership' && i.membership_id === DRIVER_MEMBERSHIP),
    ).toBe(false)
  })
})

/** A stable key that survives across pages, so a walk can assert union/uniqueness of the roster. */
const keyOf = (i: MemberSummary) =>
  i.type === 'invite' ? `invite:${i.invite_id}` : `member:${i.membership_id}`

describe('members search — parity across invites and memberships', () => {
  const queries = () => accessQueries(db, () => NOW)

  it('finds a pending invite by phone even when its name is NULL', async () => {
    await db.insert(invites).values({
      id: id('8050'),
      companyId: COMPANY,
      phoneCountryCode: '+55',
      phoneNumber: '11955550000',
      name: null,
      roles: ['driver'],
      status: 'pending',
      tokenHash: 'hash-nameless-invite',
      expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    })

    const result = await queries().members(COMPANY, { search: '11955550000' })

    expect(result.items.some((i) => i.type === 'invite' && i.invite_id === id('8050'))).toBe(true)
  })
})

describe('members — real keyset pagination', () => {
  const queries = () => accessQueries(db, () => NOW)

  const INV_A = id('8041')
  const INV_B = id('8042')
  const INV_C = id('8043')
  const CARLOS_U = id('8012')
  const DUDA_U = id('8013')
  const CARLOS_M = id('8022')
  const DUDA_M = id('8023')

  /** 3 pending invites (A newest → C oldest) plus two extra active members (Carlos, Duda). */
  const seedRoster = async () => {
    await db.insert(users).values([
      { id: CARLOS_U, name: 'Carlos', phoneCountryCode: '+55', phoneNumber: '11933333333' },
      { id: DUDA_U, name: 'Duda', phoneCountryCode: '+55', phoneNumber: '11944444444' },
    ])
    await db.insert(memberships).values([
      { id: CARLOS_M, userId: CARLOS_U, companyId: COMPANY, roles: ['driver'] },
      { id: DUDA_M, userId: DUDA_U, companyId: COMPANY, roles: ['driver'] },
    ])
    const expiresAt = new Date(NOW.getTime() + 7 * 86_400_000)
    await db.insert(invites).values([
      {
        id: INV_A,
        companyId: COMPANY,
        phoneCountryCode: '+55',
        phoneNumber: '11950000001',
        name: 'InvA',
        roles: ['driver'],
        status: 'pending',
        tokenHash: 'hash-inv-a',
        sentAt: new Date(NOW.getTime()),
        expiresAt,
      },
      {
        id: INV_B,
        companyId: COMPANY,
        phoneCountryCode: '+55',
        phoneNumber: '11950000002',
        name: 'InvB',
        roles: ['driver'],
        status: 'pending',
        tokenHash: 'hash-inv-b',
        sentAt: new Date(NOW.getTime() - 60_000),
        expiresAt,
      },
      {
        id: INV_C,
        companyId: COMPANY,
        phoneCountryCode: '+55',
        phoneNumber: '11950000003',
        name: 'InvC',
        roles: ['driver'],
        status: 'pending',
        tokenHash: 'hash-inv-c',
        sentAt: new Date(NOW.getTime() - 120_000),
        expiresAt,
      },
    ])
  }

  /** Walks every page via next_cursor, returning one key-list per page. */
  const walk = async (query: Parameters<AccessQueries['members']>[1]) => {
    const pages: string[][] = []
    let cursor: string | undefined
    for (let guard = 0; guard < 20; guard++) {
      const res = await queries().members(COMPANY, { ...query, cursor })
      pages.push(res.items.map(keyOf))
      if (!res.next_cursor) return pages
      cursor = res.next_cursor
    }
    throw new Error('pagination did not terminate')
  }

  it('walks the whole roster in pages, crossing the invite→member boundary, with no gaps or dupes', async () => {
    await seedRoster()

    const pages = await walk({ limit: 3 })

    // Roster order: InvA, InvB, InvC, Ana, Bruno, Carlos, Duda (7 rows) → pages of 3, 3, 1.
    expect(pages.map((p) => p.length)).toEqual([3, 3, 1])
    expect(pages[0]).toEqual([`invite:${INV_A}`, `invite:${INV_B}`, `invite:${INV_C}`])
    expect(pages[1]).toEqual([
      `member:${ADMIN_MEMBERSHIP}`,
      `member:${DRIVER_MEMBERSHIP}`,
      `member:${CARLOS_M}`,
    ])
    expect(pages[2]).toEqual([`member:${DUDA_M}`])

    const all = pages.flat()
    expect(new Set(all).size).toBe(7)
    expect(all).toHaveLength(7)
  })

  it('composes a role filter with the cursor across every page', async () => {
    await seedRoster()
    // An admin-only invite that role=driver must never surface, on any page.
    await db.insert(invites).values({
      id: id('8044'),
      companyId: COMPANY,
      phoneCountryCode: '+55',
      phoneNumber: '11950000009',
      name: 'AdminInv',
      roles: ['admin'],
      status: 'pending',
      tokenHash: 'hash-inv-admin',
      sentAt: new Date(NOW.getTime() + 60_000),
      expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    })

    const pages = await walk({ limit: 2, role: 'driver' })
    const all = pages.flat()

    // Drivers only: InvA, InvB, InvC (driver invites) + Bruno, Carlos, Duda (driver members) = 6.
    expect(new Set(all).size).toBe(6)
    expect(all).toContain(`member:${DRIVER_MEMBERSHIP}`)
    expect(all).toContain(`member:${CARLOS_M}`)
    expect(all).toContain(`member:${DUDA_M}`)
    expect(all).not.toContain(`invite:${id('8044')}`)
    expect(all).not.toContain(`member:${ADMIN_MEMBERSHIP}`)
  })

  it('treats a malformed cursor as the first page (never throws)', async () => {
    await seedRoster()

    const firstPage = (await queries().members(COMPANY, { limit: 3 })).items.map(keyOf)

    const garbage = await queries().members(COMPANY, { limit: 3, cursor: '!!!not-base64!!!' })
    expect(garbage.items.map(keyOf)).toEqual(firstPage)

    const wrongShape = Buffer.from(JSON.stringify({ foo: 1 })).toString('base64url')
    const decoded = await queries().members(COMPANY, { limit: 3, cursor: wrongShape })
    expect(decoded.items.map(keyOf)).toEqual(firstPage)
  })
})
