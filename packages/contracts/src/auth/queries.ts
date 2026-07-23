import { z } from 'zod'
import { uuidV7 } from '../common/ids'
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
  photo_media_id: uuidV7.nullable().optional(),
  /** From the current token, not from the user: the same person holds different roles per company. */
  roles: z.array(role),
})
export type ProfileResult = z.infer<typeof profileResult>

/**
 * Cross-tenant: served by the SESSION, not by a company-scoped token — which is why it lives in auth.
 * The web session cookie is scoped `Path=/v1/auth`, so a session-authenticated route mounted anywhere
 * else would simply never receive the cookie in a real browser.
 */
export const myCompaniesResult = z.object({ companies: z.array(companySummary) })
export type MyCompaniesResult = z.infer<typeof myCompaniesResult>
