import { describe, expect, it } from 'vitest'
import {
  PROBLEM_MEDIA_TYPE,
  PROBLEM_STATUS,
  problem,
  problemCode,
  toProblem,
} from '../src/common/problem'

describe('problemCode', () => {
  it('keeps the domain reasons LITERALLY, so the clients translation tables survive', () => {
    expect(problemCode.safeParse('locality has active producers').success).toBe(true)
    expect(problemCode.safeParse('the company would be left without an admin').success).toBe(true)
    expect(problemCode.safeParse('messaging unavailable').success).toBe(true)
  })

  /**
   * ONE convention, enforced rather than remembered. `code` is the stable string a client switches on,
   * so a code that spells its words differently from every other is a trap that gets more expensive
   * every month — `messaging_unavailable` was that outlier among `authentication required` and its
   * twenty-odd siblings, and it had already reached the mobile login's copy table.
   */
  it('spells every code the same way — words separated by spaces or hyphens, never underscores', () => {
    for (const code of problemCode.options) {
      expect(code, code).not.toContain('_')
    }
  })

  it('rejects a code nobody declared', () => {
    expect(problemCode.safeParse('something went wrong').success).toBe(false)
  })

  it('maps every declared code to a status', () => {
    for (const code of problemCode.options) {
      expect(PROBLEM_STATUS[code], code).toBeGreaterThanOrEqual(400)
    }
  })
})

describe('PROBLEM_STATUS', () => {
  it('sends absences to 404 and state refusals to 409', () => {
    expect(PROBLEM_STATUS['producer not found']).toBe(404)
    expect(PROBLEM_STATUS['unknown or inactive locality']).toBe(404)
    expect(PROBLEM_STATUS['already invited']).toBe(409)
    expect(PROBLEM_STATUS['locality is referenced by routes']).toBe(409)
  })

  it('separates the credential failures from the domain ones', () => {
    expect(PROBLEM_STATUS['invalid or expired session']).toBe(401)
    expect(PROBLEM_STATUS['invalid code']).toBe(401)
    expect(PROBLEM_STATUS['no membership in this company']).toBe(403)
    expect(PROBLEM_STATUS['role required']).toBe(403)
  })

  it('throttles the OTP anti-abuse verdicts and reports a missing provider as unavailable', () => {
    expect(PROBLEM_STATUS.cooldown).toBe(429)
    expect(PROBLEM_STATUS['hourly-cap']).toBe(429)
    expect(PROBLEM_STATUS['too-many-attempts']).toBe(429)
    expect(PROBLEM_STATUS['messaging unavailable']).toBe(503)
  })

  it('keeps the admin invariant a conflict, not a validation error', () => {
    expect(PROBLEM_STATUS['the company would be left without an admin']).toBe(409)
  })
})

describe('toProblem', () => {
  it('builds a full RFC 9457 body from a code alone', () => {
    const body = toProblem('locality has active producers')
    expect(body).toEqual({
      type: '/errors/locality-has-active-producers',
      title: 'Locality has active producers',
      status: 409,
      code: 'locality has active producers',
    })
  })

  it('carries an optional human detail without touching the code', () => {
    const body = toProblem('role required', "role 'admin' required")
    expect(body.code).toBe('role required')
    expect(body.detail).toBe("role 'admin' required")
    expect(body.status).toBe(403)
  })

  it('slugifies a multi-word code into a single URL segment', () => {
    expect(toProblem('messaging unavailable').type).toBe('/errors/messaging-unavailable')
    expect(toProblem('messaging unavailable').title).toBe('Messaging unavailable')
  })
})

describe('problem schema', () => {
  it('parses a well-formed body', () => {
    expect(problem.parse(toProblem('route not found')).status).toBe(404)
  })

  /**
   * Deliberate: `code` is a plain string here, not the enum. A client must never fail to READ an
   * error just because the server learned a new code — that would turn a 404 into a parse crash.
   */
  it('accepts a code the client has never heard of', () => {
    const forward = { type: '/errors/x', title: 'X', status: 418, code: 'brand new code' }
    expect(problem.safeParse(forward).success).toBe(true)
  })

  it('rejects a 2xx status — a problem is always a failure', () => {
    expect(problem.safeParse({ type: '/e', title: 'T', status: 200, code: 'x' }).success).toBe(
      false,
    )
  })

  it('declares its media type', () => {
    expect(PROBLEM_MEDIA_TYPE).toBe('application/problem+json')
  })
})
