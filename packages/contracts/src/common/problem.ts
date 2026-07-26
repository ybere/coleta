import { z } from 'zod'

/** The media type RFC 9457 mandates. A generic `application/json` would defeat content negotiation. */
export const PROBLEM_MEDIA_TYPE = 'application/problem+json'

/**
 * Every machine-readable failure this API answers with.
 *
 * The domain entries are the `reason` strings the command layer used to return inside an HTTP 200
 * body. They are kept LITERALLY — spaces and all — so the clients' translation tables (the `REASONS`
 * map in the web's InviteForm, the `ORPHAN` constant in MemberDetail) survive the move to
 * problem+json without a rewrite. See ADR-0008.
 */
export const problemCode = z.enum([
  // 404 — the resource is absent from this tenant
  'producer not found',
  'locality not found',
  'route not found',
  'invite not found',
  'membership not found',
  'driver not found',
  'user not found',
  'company not found',
  'media not found',
  'destination locality not found',
  'unknown or inactive locality',
  'run not found',
  'entry not found',
  // 409 — well-formed, but the current state refuses it
  'already a member',
  'already invited',
  'locality has active producers',
  'locality is referenced by routes',
  'invite is not pending',
  'the company would be left without an admin',
  'producer not in run snapshot',
  'producer already in run snapshot',
  'entry already superseded',
  'entry is not a loose collection',
  'entry is not a producer collection',
  'entry is not a run measurement',
  'entry belongs to another run',
  'no conflict for this producer and date',
  'source entry is not part of this conflict',
  // 401 — the credential is missing, wrong or dead. `consumed` and `expired` describe an OTP that
  // will never confirm again; they are deliberately as unhelpful to a guesser as `invalid code`.
  'authentication required',
  'invalid code',
  'consumed',
  'expired',
  'invalid or expired session',
  'invalid or expired access token',
  // 403 — authenticated, but not allowed here
  'no membership in this company',
  'role required',
  // 429 — the anti-abuse baseline of @coleta/core speaking
  'cooldown',
  'hourly-cap',
  'too-many-attempts',
  // 413/415 — the upload lane refuses the declared bytes before minting a presigned URL
  'media too large',
  'unsupported media type',
  // the rest
  'messaging unavailable',
  'validation failed',
  'no such endpoint',
  'internal error',
])
export type ProblemCode = z.infer<typeof problemCode>

/** The single place a code becomes a status. Adding a code without a status is a type error. */
export const PROBLEM_STATUS: Record<ProblemCode, number> = {
  'producer not found': 404,
  'locality not found': 404,
  'route not found': 404,
  'invite not found': 404,
  'membership not found': 404,
  'driver not found': 404,
  'user not found': 404,
  'company not found': 404,
  'media not found': 404,
  'destination locality not found': 404,
  'unknown or inactive locality': 404,
  'run not found': 404,
  'entry not found': 404,

  'already a member': 409,
  'already invited': 409,
  'locality has active producers': 409,
  'locality is referenced by routes': 409,
  'invite is not pending': 409,
  'the company would be left without an admin': 409,
  'producer not in run snapshot': 409,
  'producer already in run snapshot': 409,
  'entry already superseded': 409,
  'entry is not a loose collection': 409,
  'entry is not a producer collection': 409,
  'entry is not a run measurement': 409,
  'entry belongs to another run': 409,
  'no conflict for this producer and date': 409,
  'source entry is not part of this conflict': 409,

  'authentication required': 401,
  'invalid code': 401,
  consumed: 401,
  expired: 401,
  'invalid or expired session': 401,
  'invalid or expired access token': 401,

  'no membership in this company': 403,
  'role required': 403,

  cooldown: 429,
  'hourly-cap': 429,
  'too-many-attempts': 429,

  'media too large': 413,
  'unsupported media type': 415,

  'messaging unavailable': 503,
  'validation failed': 400,
  'no such endpoint': 404,
  'internal error': 500,
}

/**
 * RFC 9457 problem details.
 *
 * `code` is a plain string, NOT the enum: a client must never fail to READ an error just because the
 * server learned a new code — that would turn a 404 into a parse crash. `problemCode` is what the
 * server may PRODUCE; this is what a client will ACCEPT.
 */
export const problem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int().min(400).max(599),
  code: z.string().min(1),
  detail: z.string().optional(),
})
export type Problem = z.infer<typeof problem>

const slug = (code: string) =>
  code
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const titleise = (code: string) => {
  const spaced = code.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** Builds the body from the code alone — status, type and title are all derived, never hand-written. */
export function toProblem(code: ProblemCode, detail?: string): Problem {
  return {
    type: `/errors/${slug(code)}`,
    title: titleise(code),
    status: PROBLEM_STATUS[code],
    code,
    ...(detail !== undefined ? { detail } : {}),
  }
}
