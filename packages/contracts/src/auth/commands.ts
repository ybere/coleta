import { z } from 'zod'
import { uuidV7 } from '../common/ids'
import { phone } from '../common/phone'

/** Exactly the two roles this system has. Anything else is a contract violation, not a new feature. */
export const role = z.enum(['admin', 'driver'])
export type Role = z.infer<typeof role>

/**
 * Device metadata attached to a session. On the Admin Web this is filled from the `Sec-CH-UA-*` Client
 * Hints headers; on the app the client builds the same shape from `expo-device`. Same column, same
 * shape, two origins — see the spec, §2.
 */
export const clientHints = z.object({
  platform: z.string().max(64).optional(),
  platform_version: z.string().max(64).optional(),
  model: z.string().max(128).optional(),
  mobile: z.boolean().optional(),
  brand: z.string().max(64).optional(),
})
export type ClientHints = z.infer<typeof clientHints>

/**
 * POST /v1/auth/otp — answers 202: the message was dispatched, and there is nothing to GET
 * afterwards (being unreadable is the whole point of an OTP). Resending is the SAME request, not a
 * separate verb.
 */
export const requestOtp = z.object({ phone })
export type RequestOtp = z.infer<typeof requestOtp>

/** POST /v1/auth/otp/confirm — 201: the code is exchanged for a session. */
export const confirmOtp = z.object({
  phone,
  code: z.string().regex(/^\d{6}$/, 'the code is exactly 6 digits'),
  client_hints: clientHints.optional(),
})
export type ConfirmOtp = z.infer<typeof confirmOtp>

/**
 * POST /v1/auth/access-tokens — refresh AND company switch in one request: same session, no new OTP.
 * Emission is ALWAYS explicit; even with a single membership the client posts here after confirming
 * the OTP. One path, no special case.
 */
export const issueAccessToken = z.object({ company_id: uuidV7 })
export type IssueAccessToken = z.infer<typeof issueAccessToken>

/**
 * DELETE /v1/auth/sessions/current — the scope travels in the querystring, because a DELETE with a
 * body is poorly supported and widely discouraged.
 */
export const endSessionQuery = z.object({
  scope: z.enum(['current', 'all']).default('current'),
})
export type EndSessionQuery = z.infer<typeof endSessionQuery>

/**
 * POST /v1/auth/me/photo/uploads — opens the avatar upload lane. Only the declared content type travels;
 * the SERVER mints the object key (namespaced by user), so the client never chooses where bytes land.
 * Format/size policy is enforced in the auth module, decoupled from other domains' upload rules.
 */
export const startPhotoUpload = z.object({
  content_type: z.string().min(1),
})
export type StartPhotoUpload = z.infer<typeof startPhotoUpload>
