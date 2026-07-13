import { describe, expect, it } from 'vitest'
import { checkOtpAttempt, checkOtpSend, OTP_POLICY } from '../src/auth/otp-rate-limit'

const NOW = new Date('2026-07-12T12:00:00Z')
const secondsAgo = (s: number) => new Date(NOW.getTime() - s * 1000)
const minutesAgo = (m: number) => secondsAgo(m * 60)

describe('checkOtpSend', () => {
  it('allows the first send', () => {
    expect(checkOtpSend({ recentSends: [], now: NOW })).toEqual({ allowed: true })
  })

  it('rejects a resend inside the 60s cooldown', () => {
    const verdict = checkOtpSend({ recentSends: [{ sentAt: secondsAgo(30) }], now: NOW })
    expect(verdict).toEqual({ allowed: false, reason: 'cooldown' })
  })

  it('allows a resend exactly at the cooldown boundary', () => {
    expect(checkOtpSend({ recentSends: [{ sentAt: secondsAgo(60) }], now: NOW })).toEqual({
      allowed: true,
    })
  })

  it('rejects the 6th send within the hour', () => {
    const recentSends = [2, 10, 20, 30, 40].map((m) => ({ sentAt: minutesAgo(m) }))
    expect(checkOtpSend({ recentSends, now: NOW })).toEqual({
      allowed: false,
      reason: 'hourly-cap',
    })
  })

  it('does not count sends older than an hour toward the cap', () => {
    const recentSends = [2, 10, 20, 30, 61, 90].map((m) => ({ sentAt: minutesAgo(m) }))
    expect(checkOtpSend({ recentSends, now: NOW })).toEqual({ allowed: true })
  })

  it('exposes the policy it enforces', () => {
    expect(OTP_POLICY).toEqual({
      codeLength: 6,
      cooldownSeconds: 60,
      maxSendsPerHour: 5,
      expiryMinutes: 10,
      maxAttempts: 5,
    })
  })
})

describe('checkOtpAttempt', () => {
  const fresh = { attempts: 0, expiresAt: new Date(NOW.getTime() + 60_000), consumedAt: null }

  it('allows an attempt on a fresh code', () => {
    expect(checkOtpAttempt({ ...fresh, now: NOW })).toEqual({ allowed: true })
  })

  it('rejects an expired code', () => {
    const expiresAt = new Date(NOW.getTime() - 1000)
    expect(checkOtpAttempt({ ...fresh, expiresAt, now: NOW })).toEqual({
      allowed: false,
      reason: 'expired',
    })
  })

  it('rejects a code already consumed', () => {
    expect(checkOtpAttempt({ ...fresh, consumedAt: minutesAgo(1), now: NOW })).toEqual({
      allowed: false,
      reason: 'consumed',
    })
  })

  it('rejects the 6th attempt', () => {
    expect(checkOtpAttempt({ ...fresh, attempts: 5, now: NOW })).toEqual({
      allowed: false,
      reason: 'too-many-attempts',
    })
  })

  it('allows the 5th attempt', () => {
    expect(checkOtpAttempt({ ...fresh, attempts: 4, now: NOW })).toEqual({ allowed: true })
  })
})
