import {
  accessTokenResult,
  type ConfirmOtp,
  confirmOtp,
  confirmOtpResult,
  type EndSession,
  endSession,
  type IssueAccessToken,
  issueAccessToken,
  myCompaniesResult,
  profileResult,
  type RequestOtp,
  requestOtp,
} from '@coleta/contracts'
import { z } from 'zod'
import type { Http } from './http'

const commandOutcome = z.union([
  z.object({ status: z.literal('accepted') }),
  z.object({ status: z.literal('rejected'), reason: z.string() }),
])

/**
 * The auth client owns the token store's lifecycle: it is the only place tokens are written, so no caller
 * ever has to remember to save one. Inputs are validated against the contract BEFORE the request goes
 * out — a five-digit code should not cost a round trip.
 */
export function createAuthClient(http: Http) {
  return {
    requestOtp: (cmd: RequestOtp) =>
      http.post('/v1/auth/request-otp', requestOtp.parse(cmd), commandOutcome),

    async confirmOtp(cmd: ConfirmOtp) {
      const result = await http.post(
        '/v1/auth/confirm-otp',
        confirmOtp.parse(cmd),
        z.union([
          confirmOtpResult,
          z.object({ status: z.literal('rejected'), reason: z.string() }),
        ]),
      )
      // Present only for native. On the web the refresh token came back as an httpOnly cookie and is,
      // by design, invisible here.
      if ('session_token' in result && result.session_token) {
        http.tokens.setSessionToken(result.session_token)
      }
      return result
    },

    async issueAccessToken(cmd: IssueAccessToken) {
      const result = await http.post(
        '/v1/auth/issue-access-token',
        issueAccessToken.parse(cmd),
        z.union([
          accessTokenResult,
          z.object({ status: z.literal('rejected'), reason: z.string() }),
        ]),
      )
      if ('access_token' in result) {
        http.tokens.setAccessToken(result.access_token)
        // Remembered so a later 401 knows which company to refresh back into.
        http.tokens.setCompanyId(result.company_id)
      }
      return result
    },

    async endSession(cmd: EndSession) {
      // finally, not then: the request may fail (network down, or another tab already revoked the
      // session and the server 401s). The user asked to leave — locally, they always do.
      try {
        return await http.post('/v1/auth/end-session', endSession.parse(cmd), commandOutcome)
      } finally {
        http.tokens.setAccessToken(undefined)
        http.tokens.setSessionToken(undefined)
        http.tokens.setCompanyId(undefined)
      }
    },

    profile: () => http.get('/v1/auth/profile', undefined, profileResult),

    /** Session-authenticated and cross-tenant — the Admin Web's entire silent refresh on boot. */
    myCompanies: () => http.get('/v1/auth/my-companies', undefined, myCompaniesResult),
  }
}
