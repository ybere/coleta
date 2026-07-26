import type { ClientHints, CompanySummary, Phone, ProblemCode, Role } from '@coleta/contracts'
import { checkOtpAttempt, checkOtpSend, OTP_POLICY } from '@coleta/core'
import { and, desc, eq, gt, type SQL, sql } from 'drizzle-orm'
import { SESSION_TTL_DAYS, type Secrets } from '../../auth/secrets'
import type { TokenService } from '../../auth/token-service'
import { reject } from '../../lib/domain-error'
import { newUuidV7 } from '../../lib/ids'
import { userPhotoFolder } from '../../storage/keys'
import type { StoragePort } from '../../storage/port'
import { createStorageService } from '../../storage/service'
import type { Db, Transaction } from '../catalog/repository'
import { ensureUserByPhone, liveSession } from '../identity/repository'
import { companies, invites, memberships, otpCodes, sessions, users } from '../identity/schema'
import type { MessagingPort } from '../messaging/port'
import { accessToken } from './token-types'

/**
 * The service THROWS a DomainError on a refusal now, so its return types describe success only. The
 * `reason` strings the OTP policy produces (`cooldown`, `hourly-cap`, `expired`, …) survive verbatim
 * as problem codes, which is what keeps the login screen's message table valid (ADR-0008).
 */
interface ConfirmResult {
  session_token: string
  companies: CompanySummary[]
}

interface TokenResult {
  access_token: string
  company_id: string
  roles: Role[]
}

/**
 * Turns every pending, unexpired invite for this phone into a membership. THE one conversion path:
 * the automatic route (first OTP login, here) and the explicit route (`access/accept-invite`, a later
 * slice) both call this, so they cannot drift. Idempotent — an already-accepted invite is not re-applied.
 */
async function convertPendingInvites(
  tx: Transaction,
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
  tokens: TokenService
  secrets: Secrets
  /**
   * NULL means "no way to reach a phone" — which is production until the provider slice lands.
   * With a null port, requesting a code refuses up front and none is ever generated or logged.
   */
  messaging: MessagingPort | null
  /**
   * A code that OTP confirmation accepts in addition to the real one. Only the dev auth module (dev.ts)
   * passes a non-null value; the production module always passes null. Independent of `messaging`:
   * the day a real provider lands, messaging becomes non-null in production and this must not come along.
   */
  devOtpCode: string | null
  /**
   * Where the profile photo's bytes live. The auth slice reuses the shared storage core (key minting,
   * presigning, verification) but owns its OWN format/size policy and its OWN routes — upload rules are
   * deliberately decoupled per domain.
   */
  storage: StoragePort
  /** The clock, injected — see the Global Constraints. */
  now: () => Date
}

/** ~5min. The profile is read on load and the URL is consumed immediately by an <img>. Per-domain TTL. */
const PROFILE_PHOTO_URL_TTL_SECONDS = 5 * 60
/** The avatar policy — auth's own, never shared with the media library's. */
const AVATAR_CONTENT_TYPES = ['image/jpeg', 'image/png']
const AVATAR_MAX_BYTES = 5 * 1024 * 1024

export function createAuthService({
  db,
  tokens,
  secrets,
  messaging,
  devOtpCode,
  storage,
  now,
}: AuthServiceDeps) {
  const files = createStorageService(storage)
  /**
   * The profile as the clients read it. The photo travels as a FRESHLY PRESIGNED url, never as a key:
   * the key is a storage capability with no reason to leave the server. Only an `available` photo has
   * bytes to sign for; `photo_status` still goes out so the UI can show uploading/failed instead of
   * silently falling back to initials. Shared by `profile` and the photo completion.
   */
  async function buildProfile(userId: string, roles: Role[]) {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
    if (!user) return null
    const initials =
      user.name
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => part[0]!.toUpperCase())
        .slice(0, 2)
        .join('') || '?'
    const photoUrl =
      user.photoStatus === 'available' && user.photoKey
        ? (await files.presignRead(user.photoKey, PROFILE_PHOTO_URL_TTL_SECONDS)).url
        : null
    return {
      user_id: user.id,
      name: user.name,
      phone: { country_code: user.phoneCountryCode, number: user.phoneNumber },
      initials,
      language: user.language as 'pt-BR' | 'es',
      photo_url: photoUrl,
      photo_status: user.photoStatus,
      roles,
    }
  }

  /** The companies a user may act in, with the roles they hold there. Inactive memberships grant nothing. */
  async function companiesOf(tx: Transaction, userId: string): Promise<CompanySummary[]> {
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

  /**
   * The shared body of both issue methods: a live session (however the caller identified it), an
   * ACTIVE membership in the requested company, and only then a signed access token.
   */
  async function mintAccessToken(
    sessionFilter: SQL,
    companyId: string,
    at: Date,
  ): Promise<TokenResult> {
    const [session] = await db
      .select({ id: sessions.id, userId: sessions.userId })
      .from(sessions)
      .where(and(sessionFilter, liveSession(at)))
      .limit(1)
    if (!session) reject('invalid or expired session')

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
    if (!membership) reject('no membership in this company')

    const roles = membership.roles as Role[]
    const access_token = await tokens.encode(
      accessToken,
      { session_id: session.id, user_id: session.userId, company_id: companyId, roles },
      at,
    )
    return { access_token, company_id: companyId, roles }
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
    async requestOtp(phone: Phone, ip: string | undefined): Promise<void> {
      if (!messaging) reject('messaging unavailable')
      const at = now()
      const hourAgo = new Date(at.getTime() - 3_600_000)
      // The row id is minted HERE. It used to come from the client, so that a retried command could
      // be recognised as its own duplicate; a POST that dispatches a message is not idempotent, and
      // the cooldown below is the honest answer to a retry (429, not a silent success).
      const id = newUuidV7(at)

      const code = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`otp-phone:${phone.country_code}${phone.number}`}))`,
        )
        if (ip) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`otp-ip:${ip}`}))`)
        }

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
        if (!phoneVerdict.allowed) reject(phoneVerdict.reason as ProblemCode)

        if (ip) {
          const byIp = await tx
            .select({ sentAt: otpCodes.createdAt })
            .from(otpCodes)
            .where(and(eq(otpCodes.requestIp, ip), gt(otpCodes.createdAt, hourAgo)))
          const ipVerdict = checkOtpSend({ recentSends: byIp, now: at })
          if (!ipVerdict.allowed) reject(ipVerdict.reason as ProblemCode)
        }

        const { code, hash } = secrets.newOtpCode()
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
        return code
      })

      // Delivery happens OUTSIDE the transaction: no lock held during provider I/O, and a rolled-back
      // insert never leaks a code into a message.
      await messaging.deliver({
        requester_key: `otp:${id}`,
        template: 'otp',
        phone,
        params: { code },
      })
    },

    /**
     * Verifies the newest live code, creates the user if this phone is new, converts any pending invite,
     * and opens a session. NEVER mints an access token — the client always calls issueAccessToken next,
     * even with a single company. One path, no special case (ADR-0004).
     */
    async confirmOtp(
      phone: Phone,
      code: string,
      context: { clientHints?: ClientHints; userAgent?: string; ip?: string },
    ): Promise<ConfirmResult> {
      const at = now()

      /**
       * The refusal is RETURNED from the transaction and thrown after it commits, never thrown from
       * inside it. A wrong code has to increment the attempt counter, and an exception would roll that
       * increment back — silently disarming the 5-attempt lock, which is the only thing standing
       * between a 6-digit code and a brute force.
       */
      const outcome = await db.transaction(async (tx): Promise<ConfirmResult | ProblemCode> => {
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
        if (!candidate) return 'invalid code'

        const verdict = checkOtpAttempt({
          attempts: candidate.attempts,
          expiresAt: candidate.expiresAt,
          consumedAt: candidate.consumedAt,
          now: at,
        })
        if (!verdict.allowed) return verdict.reason as ProblemCode

        const matches =
          candidate.codeHash === secrets.hashToken(code) ||
          (devOtpCode !== null && code === devOtpCode)
        if (!matches) {
          await tx
            .update(otpCodes)
            .set({ attempts: sql`${otpCodes.attempts} + 1` })
            .where(eq(otpCodes.id, candidate.id))
          return 'invalid code'
        }

        await tx.update(otpCodes).set({ consumedAt: at }).where(eq(otpCodes.id, candidate.id))

        // The invite carries a name; a self-serve first login does not. The user fills it in later.
        const userId = await ensureUserByPhone(tx, phone, '', at)

        await convertPendingInvites(tx, userId, phone, at)

        const { token, hash } = secrets.newSessionToken()
        await tx.insert(sessions).values({
          id: newUuidV7(at),
          userId,
          tokenHash: hash,
          clientHints: context.clientHints ?? null,
          userAgent: context.userAgent ?? null,
          createdIp: context.ip ?? null,
          expiresAt: new Date(at.getTime() + SESSION_TTL_DAYS * 86_400_000),
        })

        return { session_token: token, companies: await companiesOf(tx, userId) }
      })

      if (typeof outcome === 'string') reject(outcome)
      return outcome
    },

    /**
     * Refresh AND company switch. THIS is where the database is consulted — a revoked or expired session
     * cannot forge a new access token, which is the whole security model of the short-lived JWT.
     */
    async issueAccessToken(sessionToken: string, companyId: string): Promise<TokenResult> {
      return mintAccessToken(
        eq(sessions.tokenHash, secrets.hashToken(sessionToken)),
        companyId,
        now(),
      )
    },

    /**
     * The guard already resolved the cookie/bearer into a session id — the route never sees the raw
     * token (on the web it CANNOT: the cookie is httpOnly and the guard consumed it). Same rules as
     * issueAccessToken, keyed by id.
     */
    async issueAccessTokenForSession(sessionId: string, companyId: string): Promise<TokenResult> {
      return mintAccessToken(eq(sessions.id, sessionId), companyId, now())
    },

    /**
     * DELETE the session, keyed by the id the guard resolved. `current` kills this device; `all` is
     * the panic button. Already-issued JWTs die within 15 minutes either way.
     */
    async endSessionById(
      sessionId: string,
      userId: string,
      scope: 'current' | 'all',
    ): Promise<void> {
      await db
        .update(sessions)
        .set({ revokedAt: now() })
        .where(scope === 'all' ? eq(sessions.userId, userId) : eq(sessions.id, sessionId))
    },

    /** Same, keyed by the raw token — the seed CLI and the tests reach a session this way. */
    async endSession(sessionToken: string, scope: 'current' | 'all'): Promise<void> {
      const at = now()
      const [session] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(eq(sessions.tokenHash, secrets.hashToken(sessionToken)))
        .limit(1)
      if (!session) reject('invalid or expired session')

      await db
        .update(sessions)
        .set({ revokedAt: at })
        .where(scope === 'all' ? eq(sessions.userId, session.userId) : eq(sessions.id, session.id))
    },

    profile: buildProfile,

    /**
     * Opens the avatar upload lane. The SERVER mints the key under `profile/{user_id}/`, so the client
     * never chooses where bytes land and can never bind the photo to somebody else's object. Format is
     * checked here (auth's own policy) and the presigned PUT is bound to it, so storage itself refuses a
     * mismatching Content-Type.
     */
    async startPhotoUpload(userId: string, contentType: string) {
      if (!AVATAR_CONTENT_TYPES.includes(contentType)) reject('unsupported media type')
      // The key we are about to overwrite points at whatever a prior attempt left; capture it so the
      // fresh lane does not orphan it.
      const [existing] = await db
        .select({ photoKey: users.photoKey })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1)
      const target = await files.mintUpload({
        folder: userPhotoFolder(userId),
        contentType,
      })
      await db
        .update(users)
        .set({ photoKey: target.key, photoStatus: 'uploading', updatedAt: now() })
        .where(eq(users.id, userId))
      // Delete AFTER the row points at the new key — a failed delete leaves a stray object, never a row
      // referencing one that is gone.
      if (existing?.photoKey) await files.deleteObject(existing.photoKey)
      return { upload_url: target.uploadUrl, expires_at: target.expiresAt.toISOString() }
    },

    /**
     * Verifies the upload landed. It reads the key from the USER ROW — a client-supplied key is never
     * accepted, so there is nothing to spoof. Absent, empty or over the avatar cap → `failed`.
     */
    async completePhotoUpload(userId: string, roles: Role[]) {
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
      if (!user) reject('user not found')
      if (!user.photoKey) reject('media not found', 'no photo upload was opened')
      const object = await files.verifyObject(user.photoKey)
      const landed = object !== null && object.size > 0 && object.size <= AVATAR_MAX_BYTES
      await db
        .update(users)
        .set({ photoStatus: landed ? 'available' : 'failed', updatedAt: now() })
        .where(eq(users.id, userId))
      // A landed-but-rejected object (empty or over the cap) is an orphan once the row is `failed` — remove
      // it. Nothing to delete when it never landed (`object` is null).
      if (!landed && object !== null) await files.deleteObject(user.photoKey)
      return buildProfile(userId, roles)
    },

    /** Clears the photo and removes the object. Idempotent: no photo is already the desired end state. */
    async deletePhoto(userId: string) {
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
      if (!user) reject('user not found')
      if (!user.photoKey) return
      await db
        .update(users)
        .set({ photoKey: null, photoStatus: null, updatedAt: now() })
        .where(eq(users.id, userId))
      await files.deleteObject(user.photoKey)
    },

    companiesOfUser(userId: string): Promise<CompanySummary[]> {
      return db.transaction((tx) => companiesOf(tx, userId))
    },
  }
}

export type AuthService = ReturnType<typeof createAuthService>
