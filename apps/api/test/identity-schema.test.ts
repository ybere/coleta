import { role } from '@coleta/contracts'
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { companies, invites, memberships, roleEnum, users } from '../src/modules/identity/schema'
import { databaseConfigOf } from './support/database-config'

let container: StartedPostgreSqlContainer
let db: ReturnType<typeof createDb>['db']
let close: () => Promise<void>

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const USER = '01890a5d-ac96-774b-bcce-b302099a8002'

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start()
  const config = databaseConfigOf(container)
  await runMigrations(config)
  const created = createDb(config)
  db = created.db
  close = created.close
  await db
    .insert(companies)
    .values({ id: COMPANY, name: 'Laticínio Boa Vista', city: 'Piracicaba', state: 'SP' })
  await db.insert(users).values({
    id: USER,
    name: 'Ana',
    phoneCountryCode: '+55',
    phoneNumber: '11987654321',
  })
}, 120_000)

afterAll(async () => {
  await close?.()
  await container?.stop()
})

describe('identity schema', () => {
  it('enforces one user per phone, globally', async () => {
    await expect(
      db.insert(users).values({
        id: '01890a5d-ac96-774b-bcce-b302099a8003',
        name: 'Impostor',
        phoneCountryCode: '+55',
        phoneNumber: '11987654321',
      }),
    ).rejects.toThrow()
  })

  it('enforces one membership per (user, company)', async () => {
    await db.insert(memberships).values({
      id: '01890a5d-ac96-774b-bcce-b302099a8004',
      userId: USER,
      companyId: COMPANY,
      roles: ['admin'],
    })
    await expect(
      db.insert(memberships).values({
        id: '01890a5d-ac96-774b-bcce-b302099a8005',
        userId: USER,
        companyId: COMPANY,
        roles: ['driver'],
      }),
    ).rejects.toThrow()
  })

  it('refuses a membership pointing at a company that does not exist', async () => {
    await expect(
      db.insert(memberships).values({
        id: '01890a5d-ac96-774b-bcce-b302099a8006',
        userId: USER,
        companyId: '01890a5d-ac96-774b-bcce-b30209999999',
        roles: ['admin'],
      }),
    ).rejects.toThrow()
  })

  it('refuses a second PENDING invite for the same phone in the same company', async () => {
    const base = {
      companyId: COMPANY,
      phoneCountryCode: '+55',
      phoneNumber: '11900000000',
      roles: ['driver' as const],
      expiresAt: new Date('2026-08-01T00:00:00Z'),
    }
    await db.insert(invites).values({
      ...base,
      id: '01890a5d-ac96-774b-bcce-b302099a8007',
      tokenHash: 'hash-one',
    })
    await expect(
      db.insert(invites).values({
        ...base,
        id: '01890a5d-ac96-774b-bcce-b302099a8008',
        tokenHash: 'hash-two',
      }),
    ).rejects.toThrow()
  })

  it('keeps the pg role enum in lockstep with the contracts role enum', () => {
    // Three sites define the roles (core type, contracts enum, pg enum) with no compile-time link
    // between DB and contracts. This is the tripwire a future third role must trip.
    expect([...roleEnum.enumValues].sort()).toEqual([...role.options].sort())
  })
})
