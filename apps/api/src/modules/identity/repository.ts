import type { Phone } from '@coleta/contracts'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { newUuidV7 } from '../../lib/ids'
import type { Db, Transaction } from '../catalog/repository'
import { memberships, sessions, users } from './schema'

/**
 * THE one find-or-create for a phone identity: OTP confirmation and the seed CLI both resolve a phone to a
 * user id through here, so they cannot drift on the lookup or on what a minted row looks like. `name`
 * is used only when the row is created — an existing user's name is never overwritten by a login.
 */
export async function ensureUserByPhone(
  tx: Transaction,
  phone: Phone,
  name: string,
  now: Date,
): Promise<string> {
  const [existing] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.phoneCountryCode, phone.country_code), eq(users.phoneNumber, phone.number)))
    .limit(1)
  if (existing) return existing.id

  const userId = newUuidV7(now)
  await tx.insert(users).values({
    id: userId,
    name,
    phoneCountryCode: phone.country_code,
    phoneNumber: phone.number,
  })
  return userId
}

/**
 * What makes a session usable: not revoked, not expired. THE one definition — the guard and the
 * access-token mint both filter through it, so the rule cannot be tightened in one place and left loose
 * in the other. It is a security predicate; two copies of it is two chances to drift.
 */
export const liveSession = (now: Date) =>
  and(isNull(sessions.revokedAt), gt(sessions.expiresAt, now))

/** Reads the identity tables need on the hot path of a request. Other writes live in the auth/access services. */
export function identityRepository(db: Db) {
  return {
    /**
     * Looking a session up by HASH is the point: the token itself is never stored, so a database dump
     * yields no usable credential.
     */
    async findValidSession(tokenHash: string, now: Date) {
      const [row] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(and(eq(sessions.tokenHash, tokenHash), liveSession(now)))
        .limit(1)
      return row ?? null
    },

    /**
     * Records last activity — metadata for the future sessions screen. It feeds NO decision: the
     * session TTL is fixed, so `expiresAt` is never extended here or anywhere else.
     */
    async touchSession(sessionId: string, now: Date) {
      await db.update(sessions).set({ lastActivityAt: now }).where(eq(sessions.id, sessionId))
    },

    /** An INACTIVE membership grants nothing — it is the soft delete. */
    async findActiveMembership(userId: string, companyId: string) {
      const [row] = await db
        .select({ id: memberships.id, roles: memberships.roles })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, userId),
            eq(memberships.companyId, companyId),
            eq(memberships.active, true),
          ),
        )
        .limit(1)
      return row ?? null
    },

    async findUser(userId: string) {
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
      return row ?? null
    },
  }
}
