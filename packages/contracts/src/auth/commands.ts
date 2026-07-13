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

/** Resending is the SAME command — there is no separate resend verb. */
export const requestOtp = z.object({ id: uuidV7, phone })
export type RequestOtp = z.infer<typeof requestOtp>

export const confirmOtp = z.object({
  id: uuidV7,
  phone,
  code: z.string().regex(/^\d{6}$/, 'the code is exactly 6 digits'),
  client_hints: clientHints.optional(),
})
export type ConfirmOtp = z.infer<typeof confirmOtp>

/**
 * Refresh AND company switch, in one command: same session, no new OTP. Emission is ALWAYS explicit —
 * even with a single membership the client calls this after confirm-otp. One path, no special case.
 */
export const issueAccessToken = z.object({ id: uuidV7, company_id: uuidV7 })
export type IssueAccessToken = z.infer<typeof issueAccessToken>

export const endSession = z.object({
  id: uuidV7,
  scope: z.enum(['current', 'all']).default('current'),
})
export type EndSession = z.infer<typeof endSession>
