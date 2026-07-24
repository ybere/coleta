import { z } from 'zod'
import { uuidV7 } from '../common/ids'
import { mediaStatus } from '../common/media-status'
import { phoneValue } from '../common/phone'
import { role } from './commands'

/** One company the signed-in user belongs to, with the roles they hold there. */
export const companySummary = z.object({
  company_id: uuidV7,
  name: z.string(),
  acronym: z.string().nullable().optional(),
  roles: z.array(role),
  active: z.boolean(),
})
export type CompanySummary = z.infer<typeof companySummary>

/**
 * `session_token` is present ONLY for native clients. On the web the refresh token goes back as an
 * httpOnly cookie and MUST NOT appear in the body — if JavaScript can read it, httpOnly bought nothing
 * (ADR-0005).
 */
export const confirmOtpResult = z.object({
  session_token: z.string().optional(),
  companies: z.array(companySummary),
})
export type ConfirmOtpResult = z.infer<typeof confirmOtpResult>

export const accessTokenResult = z.object({
  access_token: z.string(),
  /** Seconds. The client refreshes before this elapses; it never persists the token. */
  expires_in: z.number().int().positive(),
  company_id: uuidV7,
  roles: z.array(role),
})
export type AccessTokenResult = z.infer<typeof accessTokenResult>

export const profileResult = z.object({
  user_id: uuidV7,
  name: z.string(),
  phone: phoneValue,
  initials: z.string(),
  language: z.enum(['pt-BR', 'es']),
  /**
   * The photo is a stored file referenced by an embedded `(key, status)` on the user — the key never
   * leaves the server. `photo_url` is a SHORT-LIVED presigned GET the server signs on each read (null
   * until the upload is `available`); `photo_status` lets the UI show uploading/failed and fall back to
   * `initials`. See docs/contracts/midia.md.
   */
  photo_url: z.string().nullable(),
  photo_status: mediaStatus.nullable(),
  /** From the current token, not from the user: the same person holds different roles per company. */
  roles: z.array(role),
})
export type ProfileResult = z.infer<typeof profileResult>

/** POST /v1/auth/me/photo/uploads response — the presigned PUT the client uploads the avatar bytes to. */
export const photoUploadGrant = z.object({
  upload_url: z.string(),
  expires_at: z.string(),
})
export type PhotoUploadGrant = z.infer<typeof photoUploadGrant>

/**
 * Cross-tenant: served by the SESSION, not by a company-scoped token — which is why it lives in auth.
 * The web session cookie is scoped `Path=/v1/auth`, so a session-authenticated route mounted anywhere
 * else would simply never receive the cookie in a real browser.
 */
export const myCompaniesResult = z.object({ companies: z.array(companySummary) })
export type MyCompaniesResult = z.infer<typeof myCompaniesResult>
