import { z } from 'zod'
import { uuidV7 } from '../common/ids'
import { mediaStatus } from '../common/media-status'

/**
 * POST /v1/companies/current/logo/uploads — opens the logo upload lane. Only the declared content type
 * travels; the SERVER mints the object key under `companies/{id}/logos/`, so the client never chooses
 * where bytes land. Format policy belongs to this domain, decoupled from the avatar's and the library's.
 */
export const startLogoUpload = z.object({
  content_type: z.string().min(1),
})
export type StartLogoUpload = z.infer<typeof startLogoUpload>

/** The presigned PUT the client uploads the logo bytes to. */
export const logoUploadGrant = z.object({
  upload_url: z.string(),
  expires_at: z.string(),
})
export type LogoUploadGrant = z.infer<typeof logoUploadGrant>

/**
 * GET /v1/companies/current — the tenant the caller's token is scoped to. `logo_url` is a SHORT-LIVED
 * presigned GET signed on each read (null until the upload is `available`); the key never leaves the
 * server. `logo_status` lets the UI show uploading/failed instead of an empty slot.
 */
export const companyDetail = z.object({
  company_id: uuidV7,
  name: z.string(),
  acronym: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  logo_url: z.string().nullable(),
  logo_status: mediaStatus.nullable(),
})
export type CompanyDetail = z.infer<typeof companyDetail>
