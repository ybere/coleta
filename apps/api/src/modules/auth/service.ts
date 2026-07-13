import type { ClientHints, CompanySummary, Phone, Role } from '@coleta/contracts'
import { checkOtpAttempt, checkOtpSend, OTP_POLICY } from '@coleta/core'
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm'
import { SESSION_TTL_DAYS, type Tokens } from '../../auth/tokens'
import { newUuidV7 } from '../../lib/ids'
import type { Db } from '../catalog/repository'
import { companies, invites, memberships, otpCodes, sessions, users } from '../identity/schema'
import type { MessagingPort } from '../messaging/port'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export type AuthResult =
  | { status: 'accepted' }
  | { status: 'duplicate' }
  | { status: 'rejected'; reason: string }

export type ConfirmResult =
  | { status: 'accepted'; session_token: string; companies: CompanySummary[] }
  | { status: 'rejected'; reason: string }

export type TokenResult =
  | { status: 'accepted'; access_token: string; company_id: string; roles: Role[] }
  | { status: 'rejected'; reason: string }

const rejected = (reason: string) => ({ status: 'rejected' as const, reason })

/**
 * Turns every pending, unexpired invite for this phone into a membership. THE one conversion path:
 * the automatic route (first OTP login, here) and the explicit route (`access/accept-invite`, a later
 * slice) both call this, so they cannot drift. Idempotent — an already-accepted invite is not re-applied.
 */
export async function convertPendingInvites(
  tx: Tx,
  userId: string,
  phone: Phone,
  now: Date,
): Promise<void> {
  const pending = await tx
    .select()
    .from(invites)
    .where(
      and(
        eq(invites.phoneCountryCode, phone.country_code),
        eq(invites.phoneNumber, phone.number),
        eq(invites.status, 'pending'),
        gt(invites.expiresAt, now),
      ),
    )

  for (const invite of pending) {
    // A membership may already exist — most commonly a DEACTIVATED one, because a new invite is the
    // admin's natural way to restore access. Accepting the invite must therefore APPLY it: reactivate
    // the row and adopt the invite's roles. An insert-or-nothing here would flip the invite to
    // 'accepted' while leaving the membership inactive — accepted on screen, no access in practice.
    await tx
      .insert(memberships)
      .values({
        id: newUuidV7(now),
        userId,
        companyId: invite.companyId,
        roles: invite.roles,
        active: true,
      })
      .onConflictDoUpdate({
        target: [memberships.userId, memberships.companyId],
        set: { roles: invite.roles, active: true, updatedAt: now },
      })

    await tx
      .update(invites)
      .set({ status: 'accepted', acceptedAt: now })
      .where(eq(invites.id, invite.id))
  }
}

export interface AuthServiceDeps {
  db: Db
  tokens: Tokens
  /**
   * NULL means "no way to reach a phone" — which is production until the provider slice lands.
   * With a null port, request-otp rejects up front and no code is ever generated or logged.
   */
  messaging: MessagingPort | null
  /** The clock, injected — see the Global Constraints. */
  now: () => Date
}

export function createAuthService({ db, tokens, messaging, now }: AuthServiceDeps) {
  /** The companies a user may act in, with the roles they hold there. Inactive memberships grant nothing. */
  async function companiesOf(tx: Tx, userId: string): Promise<CompanySummary[]> {
    const rows = await tx
      .select({
        company_id: companies.id,
        name: companies.name,
        acronym: companies.acronym,
        roles: memberships.roles,
        active: memberships.active,
      })
      .from(memberships)
      .innerJoin(companies, eq(companies.id, memberships.companyId))
      .where(and(eq(memberships.userId, userId), eq(memberships.active, true)))
    return rows.map((r) => ({ ...r, roles: r.roles as Role[] }))
  }

  return {
    /**
     * Sending IS resending — there is no separate verb. The limit is checked twice, once scoped to the
     * phone and once to the IP: a single attacker rotating phones is capped by the IP, and a phone under
     * attack from many IPs is capped by the phone.
     *
     * The check is check-then-insert, so it is serialised by advisory locks scoped to the same keys:
     * without them, N concurrent requests all read "no recent send" and all insert — the cooldown and
     * the hourly cap silently become "whatever fits in a race window", which is SMS pumping (real
     * money) the day a paid provider is behind the port.
     */
    async requestOtp(id: string, phone: Phone, ip: string | undefined): Promise<AuthResult> {
      if (!messaging) return rejected('messaging_unavailable')
      const at = now()
      const hourAgo = new Date(at.getTime() - 3_600_000)

      const outcome = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`otp-phone:${phone.country_code}${phone.number}`}))`,
        )
        if (ip) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`otp-ip:${ip}`}))`)
        }

        // The command id IS the row id: a network retry of the same command finds its own row and is
        // a duplicate, NOT a cooldown rejection — this check must come before the rate limit.
        const [already] = await tx
          .select({ id: otpCodes.id })
          .from(otpCodes)
          .where(eq(otpCodes.id, id))
          .limit(1)
        if (already) return { status: 'duplicate' as const }

        const byPhone = await tx
          .select({ sentAt: otpCodes.createdAt })
          .from(otpCodes)
          .where(
            and(
              eq(otpCodes.phoneCountryCode, phone.country_code),
              eq(otpCodes.phoneNumber, phone.number),
              gt(otpCodes.createdAt, hourAgo),
            ),
          )
        const phoneVerdict = checkOtpSend({ recentSends: byPhone, now: at })
        if (!phoneVerdict.allowed) return rejected(phoneVerdict.reason)

        if (ip) {
          const byIp = await tx
            .select({ sentAt: otpCodes.createdAt })
            .from(otpCodes)
            .where(and(eq(otpCodes.requestIp, ip), gt(otpCodes.createdAt, hourAgo)))
          const ipVerdict = checkOtpSend({ recentSends: byIp, now: at })
          if (!ipVerdict.allowed) return rejected(ipVerdict.reason)
        }

        const { code, hash } = tokens.newOtpCode()
        await tx.insert(otpCodes).values({
          id,
          phoneCountryCode: phone.country_code,
          phoneNumber: phone.number,
          codeHash: hash,
          // The rate-limit windows (cooldown, hourly cap) are computed from the injected clock, so the
          // stored timestamp MUST be that same clock — not the DB `defaultNow()`. Otherwise the domain's
          // time logic silently depends on wall-clock time (violating "time is injected"), and a frozen
          // test clock that differs from wall time makes every window check misfire.
          createdAt: at,
          expiresAt: new Date(at.getTime() + OTP_POLICY.expiryMinutes * 60_000),
          requestIp: ip ?? null,
        })
        return { status: 'accepted' as const, code }
      })

      if (outcome.status !== 'accepted') return outcome

      // Delivery happens OUTSIDE the transaction: no lock held during provider I/O, and a rolled-back
      // insert never leaks a code into a message.
      await messaging.deliver({
        requester_key: `otp:${id}`,
        template: 'otp',
        phone,
        params: { code: outcome.code },
      })
      return { status: 'accepted' }
    },

    /**
     * Verifies the newest live code, creates the user if this phone is new, converts any pending invite,
     * and opens a session. NEVER mints an access token — the client always calls issueAccessToken next,
     * even with a single company. One path, no special case (ADR-0004).
     */
    async confirmOtp(
      _id: string,
      phone: Phone,
      code: string,
      context: { clientHints?: ClientHints; userAgent?: string; ip?: string },
    ): Promise<ConfirmResult> {
      const at = now()

      return db.transaction(async (tx) => {
        // FOR UPDATE is the attempt cap's integrity: without it, N concurrent confirms all read
        // `attempts = 4`, all pass the gate, and the "5 attempts" bound becomes 5 + concurrency —
        // exactly the extra guesses a 6-digit space cannot afford. A blocked transaction re-reads the
        // committed row when the lock frees, so it sees the increments (and the consumption) that beat it.
        const [candidate] = await tx
          .select()
          .from(otpCodes)
          .where(
            and(
              eq(otpCodes.phoneCountryCode, phone.country_code),
              eq(otpCodes.phoneNumber, phone.number),
            ),
          )
          .orderBy(desc(otpCodes.createdAt))
          .limit(1)
          .for('update')

        // Deliberately the SAME reason as a wrong code: "no code was requested" would tell a caller
        // whether someone recently tried to sign in with this phone.
        if (!candidate) return rejected('invalid code')

        const verdict = checkOtpAttempt({
          attempts: candidate.attempts,
          expiresAt: candidate.expiresAt,
          consumedAt: candidate.consumedAt,
          now: at,
        })
        if (!verdict.allowed) return rejected(verdict.reason)

        if (candidate.codeHash !== tokens.hashToken(code)) {
          await tx
            .update(otpCodes)
            .set({ attempts: sql`${otpCodes.attempts} + 1` })
            .where(eq(otpCodes.id, candidate.id))
          return rejected('invalid code')
        }

        await tx.update(otpCodes).set({ consumedAt: at }).where(eq(otpCodes.id, candidate.id))

        const [existing] = await tx
          .select()
          .from(users)
          .where(
            and(
              eq(users.phoneCountryCode, phone.country_code),
              eq(users.phoneNumber, phone.number),
            ),
          )
          .limit(1)

        const userId = existing?.id ?? newUuidV7(at)
        if (!existing) {
          await tx.insert(users).values({
            id: userId,
            // The invite carries a name; a self-serve first login does not. The user fills it in later.
            name: '',
            phoneCountryCode: phone.country_code,
            phoneNumber: phone.number,
          })
        }

        await convertPendingInvites(tx, userId, phone, at)

        const { token, hash } = tokens.newSessionToken()
        await tx.insert(sessions).values({
          id: newUuidV7(at),
          userId,
          tokenHash: hash,
          clientHints: context.clientHints ?? null,
          userAgent: context.userAgent ?? null,
          createdIp: context.ip ?? null,
          expiresAt: new Date(at.getTime() + SESSION_TTL_DAYS * 86_400_000),
        })

        return {
          status: 'accepted' as const,
          session_token: token,
          companies: await companiesOf(tx, userId),
        }
      })
    },

    /**
     * Refresh AND company switch. THIS is where the database is consulted — a revoked or expired session
     * cannot forge a new access token, which is the whole security model of the short-lived JWT.
     */
    async issueAccessToken(sessionToken: string, companyId: string): Promise<TokenResult> {
      const at = now()

      const [session] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(
          and(
            eq(sessions.tokenHash, tokens.hashToken(sessionToken)),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, at),
          ),
        )
        .limit(1)
      if (!session) return rejected('invalid or expired session')

      const [membership] = await db
        .select({ roles: memberships.roles })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, session.userId),
            eq(memberships.companyId, companyId),
            eq(memberships.active, true),
          ),
        )
        .limit(1)
      if (!membership) return rejected('no membership in this company')

      const roles = membership.roles as Role[]
      const access_token = await tokens.signAccessToken(
        { session_id: session.id, user_id: session.userId, company_id: companyId, roles },
        at,
      )
      return { status: 'accepted', access_token, company_id: companyId, roles }
    },

    /**
     * The guard already resolved the cookie/bearer into a session id — the route never sees the raw
     * token (on the web it CANNOT: the cookie is httpOnly and the guard consumed it). Same rules as
     * issueAccessToken, keyed by id.
     */
    async issueAccessTokenForSession(sessionId: string, companyId: string): Promise<TokenResult> {
      const at = now()
      const [session] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(
          and(eq(sessions.id, sessionId), isNull(sessions.revokedAt), gt(sessions.expiresAt, at)),
        )
        .limit(1)
      if (!session) return rejected('invalid or expired session')

      const [membership] = await db
        .select({ roles: memberships.roles })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, session.userId),
            eq(memberships.companyId, companyId),
            eq(memberships.active, true),
          ),
        )
        .limit(1)
      if (!membership) return rejected('no membership in this company')

      const roles = membership.roles as Role[]
      const access_token = await tokens.signAccessToken(
        { session_id: session.id, user_id: session.userId, company_id: companyId, roles },
        at,
      )
      return { status: 'accepted', access_token, company_id: companyId, roles }
    },

    /** endSession, keyed by the id the guard resolved. */
    async endSessionById(
      sessionId: string,
      userId: string,
      scope: 'current' | 'all',
    ): Promise<AuthResult> {
      await db
        .update(sessions)
        .set({ revokedAt: now() })
        .where(scope === 'all' ? eq(sessions.userId, userId) : eq(sessions.id, sessionId))
      return { status: 'accepted' }
    },

    /** `current` kills this device; `all` is the panic button. Already-issued JWTs die within 15 minutes. */
    async endSession(sessionToken: string, scope: 'current' | 'all'): Promise<AuthResult> {
      const at = now()
      const [session] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(eq(sessions.tokenHash, tokens.hashToken(sessionToken)))
        .limit(1)
      if (!session) return rejected('invalid or expired session')

      await db
        .update(sessions)
        .set({ revokedAt: at })
        .where(scope === 'all' ? eq(sessions.userId, session.userId) : eq(sessions.id, session.id))
      return { status: 'accepted' }
    },

    async profile(userId: string, roles: Role[]) {
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
      if (!user) return null
      const initials =
        user.name
          .split(/\s+/)
          .filter(Boolean)
          .map((part) => part[0]!.toUpperCase())
          .slice(0, 2)
          .join('') || '?'
      return {
        user_id: user.id,
        name: user.name,
        phone: { country_code: user.phoneCountryCode, number: user.phoneNumber },
        initials,
        language: user.language as 'pt-BR' | 'es',
        photo_media_id: user.photoMediaId,
        roles,
      }
    },

    companiesOfUser(userId: string): Promise<CompanySummary[]> {
      return db.transaction((tx) => companiesOf(tx, userId))
    },
  }
}

export type AuthService = ReturnType<typeof createAuthService>
