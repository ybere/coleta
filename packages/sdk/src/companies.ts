import {
  type CompanyDetail,
  companyDetail,
  type LogoUploadGrant,
  logoUploadGrant,
  type StartLogoUpload,
  startLogoUpload,
} from '@coleta/contracts'
import type { Http } from './http'

/**
 * The company client. The addressable resource is `current`: the access token already pins exactly one
 * company, so there is no id to pass. Reading is open to any member; the logo mutations are admin-only on
 * the server, and a non-admin call simply throws an SdkError(403) here.
 */
export function createCompaniesClient(http: Http) {
  return {
    current: (): Promise<CompanyDetail> =>
      http.get('/v1/companies/current', undefined, companyDetail),

    /** Opens the logo upload lane: validates the format, returns the presigned PUT and its expiry. */
    startLogoUpload: (cmd: StartLogoUpload): Promise<LogoUploadGrant> =>
      http.post('/v1/companies/current/logo/uploads', startLogoUpload.parse(cmd), logoUploadGrant),

    /** Verifies the bytes landed and flips the logo to available/failed; answers with the fresh company. */
    completeLogoUpload: (): Promise<CompanyDetail> =>
      http.post('/v1/companies/current/logo/completion', undefined, companyDetail),

    deleteLogo: (): Promise<void> => http.del('/v1/companies/current/logo'),

    /** The whole flow in one call: open the lane, PUT the bytes straight to storage, verify, read back. */
    async uploadLogo(body: Blob | ArrayBuffer, contentType: string): Promise<CompanyDetail> {
      const grant = await http.post(
        '/v1/companies/current/logo/uploads',
        startLogoUpload.parse({ content_type: contentType }),
        logoUploadGrant,
      )
      await http.putBytes(grant.upload_url, body, contentType)
      return http.post('/v1/companies/current/logo/completion', undefined, companyDetail)
    },
  }
}
export type CompaniesClient = ReturnType<typeof createCompaniesClient>
