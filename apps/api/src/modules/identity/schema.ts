import { sql } from 'drizzle-orm'
import {
  index,
  inet,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { activeFlag, createdAt, fileRef, timestamps } from '../../db/columns'

/** Exactly the two roles the system has — matches the `role` enum in @coleta/contracts. */
export const roleEnum = pgEnum('role', ['admin', 'driver'])
export const inviteStatusEnum = pgEnum('invite_status', [
  'pending',
  'accepted',
  'expired',
  'revoked',
])

/**
 * users — global and cross-tenant: one user per phone, across every company.
 *
 * The phone is a CREDENTIAL, not the identity: the identity is `id`. That is precisely why changing a
 * phone preserves sessions and memberships — they point at the uuid, never at the number.
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    phoneCountryCode: text('phone_country_code').notNull(),
    phoneNumber: text('phone_number').notNull(),
    language: text('language').notNull().default('pt-BR'),
    /**
     * The profile photo as an embedded file reference: `photo_key` + `photo_status`. It lives on the
     * USER, not on a tenant row, because identity is cross-company — the same photo follows the person
     * into every company they belong to. The key is server-minted under `profile/{user_id}/`; the URL is
     * presigned on each read (see the auth service), so no URL is ever stored.
     */
    ...fileRef('photo'),
    ...timestamps,
  },
  (t) => [unique('users_phone_uq').on(t.phoneCountryCode, t.phoneNumber)],
)

/** companies — the tenant root. Bootstrapped by `pnpm seed` until the super-admin console exists. */
export const companies = pgTable('companies', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  acronym: text('acronym'),
  city: text('city'),
  state: text('state'),
  active: activeFlag,
  /**
   * The company logo as an embedded file reference: `logo_key` + `logo_status` — the same pair the
   * user's photo carries. Stored under `companies/{id}/logos/`, presigned on every read.
   */
  ...fileRef('logo'),
  ...timestamps,
})

/** FK to the tenant root — every company-scoped table, here and in catalog, declares it identically. */
export const companyRef = () =>
  uuid('company_id')
    .notNull()
    .references(() => companies.id)

/**
 * memberships — (user, company, roles[]). ONE row per pair, with the roles inside it: that is what lets
 * the same person be admin AND driver in the same company without a duplicate row.
 * Deactivating is soft — it cuts access while preserving history.
 */
export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    companyId: companyRef(),
    roles: roleEnum('roles').array().notNull(),
    active: activeFlag,
    ...timestamps,
  },
  (t) => [
    unique('memberships_user_company_uq').on(t.userId, t.companyId),
    index('memberships_company_id_idx').on(t.companyId),
  ],
)

/**
 * invites — its OWN aggregate. An invite is not a membership: it becomes one at the first OTP login of
 * that phone. They share a list on screen 18 only because the admin thinks of them as one roster.
 *
 * An invite that outlives `expires_at` is treated as expired LAZILY: every query that means "pending"
 * also filters `expires_at > now`. No sweep job — the row's status flips to 'expired' the day something
 * actually needs to write it, and until then the filters make the state real.
 */
export const invites = pgTable(
  'invites',
  {
    id: uuid('id').primaryKey(),
    companyId: companyRef(),
    phoneCountryCode: text('phone_country_code').notNull(),
    phoneNumber: text('phone_number').notNull(),
    name: text('name'),
    roles: roleEnum('roles').array().notNull(),
    status: inviteStatusEnum('status').notNull().default('pending'),
    /**
     * The deep-link credential — hashed, like every other credential in this schema. The plaintext
     * token exists only inside the message that carries it; a database dump must never contain a
     * usable deep link. (Losing the plaintext is fine: resending re-delivers, it never re-reads.)
     */
    tokenHash: text('token_hash').notNull().unique(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt,
  },
  (t) => [
    index('invites_phone_idx').on(t.phoneCountryCode, t.phoneNumber),
    // The roster query is WHERE company_id = ? AND status = 'pending' — a FK does not create an index.
    index('invites_company_status_idx').on(t.companyId, t.status),
    // Two concurrent create-invite calls both pass a SELECT-based duplicate check (read committed);
    // this partial unique is what actually guarantees "one pending invite per phone per company".
    uniqueIndex('invites_pending_phone_uq')
      .on(t.companyId, t.phoneCountryCode, t.phoneNumber)
      .where(sql`status = 'pending'`),
  ],
)

/**
 * sessions — the long, CROSS-COMPANY refresh credential. The TTL is FIXED: `expires_at` is written once
 * at OTP confirmation and never extended, so after 90 days the user re-authenticates by OTP. `last_activity_at`
 * is metadata for the future sessions screen; it feeds no decision.
 *
 * `token_hash` and never the token: if the database leaks, the rows are not reusable credentials.
 * `client_hints` is filled from the `Sec-CH-UA-*` headers on the web and from `expo-device` on the app —
 * same shape, two origins. `ip_location` stays NULL in this slice: we store the IP and can resolve it
 * later, rather than take on a geo-IP dependency for a screen that does not exist yet (spec §2).
 *
 * Retention: expired/revoked rows accumulate — `created_ip` is personal data (LGPD), and a purge policy
 * is deliberately a future slice (the sessions screen wants recent history). Nothing here blocks it.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    tokenHash: text('token_hash').notNull().unique(),
    clientHints: jsonb('client_hints'),
    userAgent: text('user_agent'),
    createdIp: inet('created_ip'),
    ipLocation: jsonb('ip_location'),
    createdAt,
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
)

/**
 * otp_codes — this table IS the rate limit. Cooldown, hourly cap and attempt cap are all count queries
 * over it, scoped by phone AND by IP (see @coleta/core `checkOtpSend` / `checkOtpAttempt`).
 *
 * The row id is minted by the SERVER. It used to be the command id the client sent, so a retry hit the
 * PK and was answered `duplicate` instead of sending a second code. `POST /v1/auth/otp` dispatches a
 * message and is therefore not idempotent: a retry is answered by the cooldown (429), which is the
 * honest answer and costs no second message either (ADR-0008).
 *
 * The code is stored as an HMAC, never in the clear: 6 digits is a million combinations, which a plain
 * hash in a leaked dump gives up instantly. The HMAC key is the server secret, so the dump alone is useless.
 *
 * Retention: rows are never deleted in this slice, and phone + IP are personal data (LGPD). The rate-limit
 * queries only ever look one hour back, so a future `DELETE WHERE created_at < now() - interval '24h'`
 * job is trivial — the `created_at` indexes below already serve it.
 */
export const otpCodes = pgTable(
  'otp_codes',
  {
    id: uuid('id').primaryKey(),
    phoneCountryCode: text('phone_country_code').notNull(),
    phoneNumber: text('phone_number').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    requestIp: inet('request_ip'),
    createdAt,
  },
  (t) => [
    index('otp_codes_phone_created_idx').on(t.phoneCountryCode, t.phoneNumber, t.createdAt),
    index('otp_codes_ip_created_idx').on(t.requestIp, t.createdAt),
  ],
)

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type Company = typeof companies.$inferSelect
export type NewCompany = typeof companies.$inferInsert
export type Membership = typeof memberships.$inferSelect
export type NewMembership = typeof memberships.$inferInsert
export type Invite = typeof invites.$inferSelect
export type NewInvite = typeof invites.$inferInsert
export type Session = typeof sessions.$inferSelect
export type NewSession = typeof sessions.$inferInsert
export type OtpCode = typeof otpCodes.$inferSelect
export type NewOtpCode = typeof otpCodes.$inferInsert
