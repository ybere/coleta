import type { Secrets } from '../../auth/secrets'
import type { SessionAuthenticator } from '../../plugins/auth'
import type { Db } from '../catalog/repository'
import { identityRepository } from './repository'

/**
 * Turns a presented session credential into the identity behind it. This is the adapter that satisfies
 * the guard's port, and the ONLY place that knows a session travels as plaintext and is stored hashed.
 *
 * It exists so the guard does not: a Fastify plugin that builds its own repository cannot be exercised
 * without a database, which is how testing a header parser ended up needing a container.
 */
export function createSessionAuthenticator({
  db,
  secrets,
}: {
  db: Db
  secrets: Secrets
}): SessionAuthenticator {
  const repo = identityRepository(db)

  return {
    async authenticateSession(presented: string, now: Date) {
      const session = await repo.findValidSession(secrets.hashToken(presented), now)
      // An access-token JWT presented here hashes to nothing that matches a row, so it lands exactly here.
      if (!session) return null

      // Fire-and-forget, and it MEANS it: last-activity is metadata, and a failed touch must never
      // turn a valid request into a 500. No await, and the rejection is swallowed.
      void repo.touchSession(session.id, now).catch(() => {})

      return { session_id: session.id, user_id: session.userId }
    },
  }
}
