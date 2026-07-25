import {
  type AccessTokenResult,
  accessTokenResult,
  type ConfirmOtp,
  type ConfirmOtpResult,
  confirmOtp,
  confirmOtpResult,
  type EndSessionQuery,
  endSessionQuery,
  type IssueAccessToken,
  issueAccessToken,
  myCompaniesResult,
  type PhotoUploadGrant,
  type ProfileResult,
  photoUploadGrant,
  profileResult,
  type RequestOtp,
  requestOtp,
  type StartPhotoUpload,
  startPhotoUpload,
} from '@coleta/contracts'
import type { Http } from './http'

/**
 * The auth client owns the token store's lifecycle: it is the only place tokens are written, so no caller
 * ever has to remember to save one. Inputs are validated against the contract BEFORE the request goes
 * out — a five-digit code should not cost a round trip.
 */
export function createAuthClient(http: Http) {
  return {
    /** 202: the message was dispatched. A cooldown or an hourly cap arrives as a thrown SdkError (429). */
    requestOtp: (cmd: RequestOtp): Promise<void> =>
      http.postVoid('/v1/auth/otp', requestOtp.parse(cmd)),

    async confirmOtp(cmd: ConfirmOtp): Promise<ConfirmOtpResult> {
      const result = await http.post(
        '/v1/auth/otp/confirm',
        confirmOtp.parse(cmd),
        confirmOtpResult,
      )
      // Present only for native. On the web the refresh token came back as an httpOnly cookie and is,
      // by design, invisible here.
      if (result.session_token) http.tokens.setSessionToken(result.session_token)
      return result
    },

    async issueAccessToken(cmd: IssueAccessToken): Promise<AccessTokenResult> {
      const result = await http.post(
        '/v1/auth/access-tokens',
        issueAccessToken.parse(cmd),
        accessTokenResult,
      )
      http.tokens.setAccessToken(result.access_token)
      // Remembered so a later 401 knows which company to refresh back into.
      http.tokens.setCompanyId(result.company_id)
      return result
    },

    async endSession(query: EndSessionQuery = { scope: 'current' }): Promise<void> {
      // finally, not then: the request may fail (network down, or another tab already revoked the
      // session and the server 401s). The user asked to leave — locally, they always do.
      try {
        await http.del('/v1/auth/sessions/current', endSessionQuery.parse(query))
      } finally {
        http.tokens.setAccessToken(undefined)
        http.tokens.setSessionToken(undefined)
        http.tokens.setCompanyId(undefined)
      }
    },

    me: () => http.get('/v1/auth/me', undefined, profileResult),

    /** Session-authenticated and cross-tenant — the Admin Web's entire silent refresh on boot. */
    myCompanies: () => http.get('/v1/auth/me/companies', undefined, myCompaniesResult),

    /** Opens the avatar upload lane: validates the format, returns the presigned PUT and its expiry. */
    startPhotoUpload: (cmd: StartPhotoUpload): Promise<PhotoUploadGrant> =>
      http.post('/v1/auth/me/photo/uploads', startPhotoUpload.parse(cmd), photoUploadGrant),

    /** Verifies the bytes landed and flips the photo to available/failed; answers with the fresh profile. */
    completePhotoUpload: (): Promise<ProfileResult> =>
      http.post('/v1/auth/me/photo/completion', undefined, profileResult),

    deletePhoto: (): Promise<void> => http.del('/v1/auth/me/photo'),

    /**
     * The whole flow in one call for the UI: open the lane, PUT the bytes STRAIGHT to storage (the API
     * never sees them), then verify and read the profile back. The presigned `upload_url` carries its own
     * authorization, so `putBytes` sends none of ours.
     */
    async uploadPhoto(body: Blob | ArrayBuffer, contentType: string): Promise<ProfileResult> {
      const grant = await http.post(
        '/v1/auth/me/photo/uploads',
        startPhotoUpload.parse({ content_type: contentType }),
        photoUploadGrant,
      )
      await http.putBytes(grant.upload_url, body, contentType)
      return http.post('/v1/auth/me/photo/completion', undefined, profileResult)
    },
  }
}
