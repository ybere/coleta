/**
 * The OTP anti-abuse baseline, as pure decisions. Every threshold the spec fixed lives HERE and
 * nowhere else, so there is one place to read them and one place to change them.
 *
 * `now` is a parameter, never `Date.now()`: half of this rule is about time, and a rule you cannot
 * test at an exact instant is a rule you cannot trust. The caller (the auth service) supplies the
 * clock; the same function serves the per-phone and the per-IP limit — it only ever sees a list of
 * recent sends, and does not care how the caller scoped them.
 */
export const OTP_POLICY = {
  codeLength: 6,
  cooldownSeconds: 60,
  maxSendsPerHour: 5,
  expiryMinutes: 10,
  maxAttempts: 5,
} as const

export interface OtpSend {
  sentAt: Date
}

export type RateLimitVerdict = { allowed: true } | { allowed: false; reason: string }

const ALLOWED: RateLimitVerdict = { allowed: true }
const deny = (reason: string): RateLimitVerdict => ({ allowed: false, reason })

/** May a code be sent, given the sends already made? Pass the sends for ONE scope (a phone, or an IP). */
export function checkOtpSend(params: { recentSends: OtpSend[]; now: Date }): RateLimitVerdict {
  const { recentSends, now } = params
  const cooldownStart = now.getTime() - OTP_POLICY.cooldownSeconds * 1000
  if (recentSends.some((s) => s.sentAt.getTime() > cooldownStart)) return deny('cooldown')

  const hourStart = now.getTime() - 3_600_000
  const withinHour = recentSends.filter((s) => s.sentAt.getTime() > hourStart)
  if (withinHour.length >= OTP_POLICY.maxSendsPerHour) return deny('hourly-cap')

  return ALLOWED
}

/** May this code be verified once more? */
export function checkOtpAttempt(params: {
  attempts: number
  expiresAt: Date
  consumedAt: Date | null
  now: Date
}): RateLimitVerdict {
  const { attempts, expiresAt, consumedAt, now } = params
  if (consumedAt) return deny('consumed')
  if (expiresAt.getTime() <= now.getTime()) return deny('expired')
  if (attempts >= OTP_POLICY.maxAttempts) return deny('too-many-attempts')
  return ALLOWED
}
