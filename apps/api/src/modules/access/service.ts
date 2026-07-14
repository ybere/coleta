import { randomBytes } from 'node:crypto'
import type {
  CommandResult,
  CreateInvite,
  Phone,
  ResendInvite,
  Role,
  SetMembershipStatus,
  SetRoles,
} from '@coleta/contracts'
import { type MembershipSnapshot, wouldOrphanCompany } from '@coleta/core'
import { and, eq, lte } from 'drizzle-orm'
import type { Tokens } from '../../auth/tokens'
import type { Db, Transaction } from '../catalog/repository'
import { invites, memberships, users } from '../identity/schema'
import type { MessagingPort } from '../messaging/port'

const accepted = (id: string): CommandResult => ({ status: 'accepted', id })
const duplicate = (id: string): CommandResult => ({ status: 'duplicate', id })
const rejected = (id: string, reason: string): CommandResult => ({ status: 'rejected', id, reason })

const INVITE_TTL_DAYS = 7
const ORPHAN_REASON = 'the company would be left without an admin'

const isUniqueViolation = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505'

export interface AccessServiceDeps {
  db: Db
  /** Hashes the invite token — the same pepper that protects sessions and OTP codes. */
  tokens: Tokens
  /** Null in production until the provider slice lands — invites reject, nothing is logged. */
  messaging: MessagingPort | null
  now: () => Date
}

/**
 * Team management. Every command is scoped by the `companyId` the CALLER supplies from the token — an
 * admin acts only in their own company, and a membership id from another tenant is simply not found.
 */
export function createAccessService({ db, tokens, messaging, now }: AccessServiceDeps) {
  /** The company's memberships, in the shape the pure invariant wants. */
  const snapshotOf = async (tx: Transaction, companyId: string): Promise<MembershipSnapshot[]> => {
    const rows = await tx
      .select({
        membershipId: memberships.id,
        roles: memberships.roles,
        active: memberships.active,
      })
      .from(memberships)
      .where(eq(memberships.companyId, companyId))
    return rows.map((r) => ({ ...r, roles: r.roles as Role[] }))
  }

  /**
   * The shared guard of both membership commands: the row must exist in THIS tenant, and applying the
   * change must not leave the company without an admin. Returns the rejection, or null to proceed.
   */
  const membershipChangeRejection = async (
    tx: Transaction,
    companyId: string,
    cmd: { id: string; membership_id: string },
    change: { nextRoles?: Role[]; nextActive?: boolean },
  ): Promise<CommandResult | null> => {
    const [membership] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.id, cmd.membership_id), eq(memberships.companyId, companyId)))
      .limit(1)
    if (!membership) return rejected(cmd.id, 'membership not found')

    const snapshot = await snapshotOf(tx, companyId)
    if (wouldOrphanCompany({ memberships: snapshot, membershipId: cmd.membership_id, ...change })) {
      return rejected(cmd.id, ORPHAN_REASON)
    }
    return null
  }

  return {
    /**
     * Hard reject, guided — never a silent duplicate. An active member gets "already a member"; a pending
     * invite gets "already invited", and the UI turns that into a Resend button.
     *
     * Delivery happens OUTSIDE the transaction: a rolled-back insert must never have leaked a link into
     * a message.
     */
    async createInvite(companyId: string, cmd: CreateInvite): Promise<CommandResult> {
      if (!messaging) return rejected(cmd.id, 'messaging_unavailable')
      const at = now()

      let outcome: { token: string } | CommandResult
      try {
        outcome = await db.transaction(async (tx) => {
          const [existing] = await tx.select().from(invites).where(eq(invites.id, cmd.id)).limit(1)
          if (existing) return duplicate(cmd.id)

          const [member] = await tx
            .select({ id: memberships.id })
            .from(memberships)
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(
              and(
                eq(memberships.companyId, companyId),
                eq(memberships.active, true),
                eq(users.phoneCountryCode, cmd.phone.country_code),
                eq(users.phoneNumber, cmd.phone.number),
              ),
            )
            .limit(1)
          if (member) return rejected(cmd.id, 'already a member')

          // Lazy expiry, write side: an invite past its TTL is still MARKED 'pending' (nothing sweeps),
          // and the partial unique index only looks at the status — so stale rows are retired here,
          // the one place that actually flips a row to 'expired'.
          await tx
            .update(invites)
            .set({ status: 'expired' })
            .where(
              and(
                eq(invites.companyId, companyId),
                eq(invites.phoneCountryCode, cmd.phone.country_code),
                eq(invites.phoneNumber, cmd.phone.number),
                eq(invites.status, 'pending'),
                lte(invites.expiresAt, at),
              ),
            )

          const [pending] = await tx
            .select({ id: invites.id })
            .from(invites)
            .where(
              and(
                eq(invites.companyId, companyId),
                eq(invites.status, 'pending'),
                eq(invites.phoneCountryCode, cmd.phone.country_code),
                eq(invites.phoneNumber, cmd.phone.number),
              ),
            )
            .limit(1)
          if (pending) return rejected(cmd.id, 'already invited')

          const token = randomBytes(24).toString('base64url')
          await tx.insert(invites).values({
            id: cmd.id,
            companyId,
            phoneCountryCode: cmd.phone.country_code,
            phoneNumber: cmd.phone.number,
            name: cmd.name ?? null,
            roles: cmd.roles,
            // Hashed, like every credential in this schema. The plaintext lives only in the message.
            tokenHash: tokens.hashToken(token),
            sentAt: at,
            expiresAt: new Date(at.getTime() + INVITE_TTL_DAYS * 86_400_000),
          })
          return { token }
        })
      } catch (err) {
        // Two concurrent create-invite calls both pass the SELECT check (read committed); the partial
        // unique index `invites_pending_phone_uq` resolves the race, and the loser is told the truth.
        if (isUniqueViolation(err)) return rejected(cmd.id, 'already invited')
        throw err
      }
      if ('status' in outcome) return outcome

      await messaging.deliver({
        // The key is the invite's stable identity (the command id IS the row id), reused verbatim by
        // any future resend: same logical delivery, re-dispatched.
        requester_key: `invite:${cmd.id}`,
        template: 'invite',
        phone: cmd.phone,
        params: { token: outcome.token },
      })
      return accepted(cmd.id)
    },

    async resendInvite(companyId: string, cmd: ResendInvite): Promise<CommandResult> {
      if (!messaging) return rejected(cmd.id, 'messaging_unavailable')
      const at = now()

      const outcome = await db.transaction(
        async (tx): Promise<{ token: string; phone: Phone; inviteId: string } | CommandResult> => {
          const [invite] = await tx
            .select()
            .from(invites)
            .where(and(eq(invites.id, cmd.invite_id), eq(invites.companyId, companyId)))
            .limit(1)
          if (!invite) return rejected(cmd.id, 'invite not found')
          if (invite.status !== 'pending') return rejected(cmd.id, 'invite is not pending')

          // The stored HASH cannot be re-read into a link, so a resend mints a fresh token — which also
          // rotates the credential: the old message stops working the moment the new one is sent.
          const token = randomBytes(24).toString('base64url')
          await tx
            .update(invites)
            .set({
              tokenHash: tokens.hashToken(token),
              sentAt: at,
              expiresAt: new Date(at.getTime() + INVITE_TTL_DAYS * 86_400_000),
            })
            .where(eq(invites.id, invite.id))

          return {
            token,
            phone: { country_code: invite.phoneCountryCode, number: invite.phoneNumber },
            inviteId: invite.id,
          }
        },
      )
      if ('status' in outcome) return outcome

      // The SAME requester_key as the original send (the invite id, never the resend command id): a
      // resend is the same logical delivery dispatched again — the future deliveries table dedupes
      // creation by this key and counts this as attempts++ (ADR-0006).
      await messaging.deliver({
        requester_key: `invite:${outcome.inviteId}`,
        template: 'invite',
        phone: outcome.phone,
        params: { token: outcome.token },
      })
      return accepted(cmd.id)
    },

    /** The complete desired set, not a delta. Idempotent. Guarded by the invariant. */
    async setRoles(companyId: string, cmd: SetRoles): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const rejection = await membershipChangeRejection(tx, companyId, cmd, {
          nextRoles: cmd.roles,
        })
        if (rejection) return rejection

        await tx
          .update(memberships)
          .set({ roles: cmd.roles, updatedAt: now() })
          .where(eq(memberships.id, cmd.membership_id))
        return accepted(cmd.id)
      })
    },

    /** Soft delete/restore — ONE parameterised command, though the UI shows two buttons. */
    async setMembershipStatus(companyId: string, cmd: SetMembershipStatus): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const rejection = await membershipChangeRejection(tx, companyId, cmd, {
          nextActive: cmd.active,
        })
        if (rejection) return rejection

        await tx
          .update(memberships)
          .set({ active: cmd.active, updatedAt: now() })
          .where(eq(memberships.id, cmd.membership_id))
        return accepted(cmd.id)
      })
    },
  }
}

export type AccessService = ReturnType<typeof createAccessService>
