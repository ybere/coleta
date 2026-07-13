import { and, eq, gt, isNull } from 'drizzle-orm'
import type { Db } from '../catalog/repository'
import { memberships, sessions, users } from './schema'

/** Reads the identity tables need on the hot path of a request. Writes live in the auth/access services. */
export function identityRepository(db: Db) {
  return {
    /**
     * A session is valid only when it is neither revoked nor expired. Looking it up by HASH is the point:
     * the token itself is never stored, so a database dump yields no usable credential.
     */
    async findValidSession(tokenHash: string, now: Date) {
      const [row] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(
          and(
            eq(sessions.tokenHash, tokenHash),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
          ),
        )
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

export type IdentityRepository = ReturnType<typeof identityRepository>
