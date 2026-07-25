import type { CompanyDetail } from '@coleta/contracts'
import { eq } from 'drizzle-orm'
import { reject } from '../../lib/domain-error'
import { companyLogoFolder } from '../../storage/keys'
import type { StoragePort } from '../../storage/port'
import { createStorageService } from '../../storage/service'
import type { Db } from '../catalog/repository'
import { companies } from '../identity/schema'

/** ~5min. The company is read on load and the URL is consumed immediately by an <img>. Per-domain TTL. */
const LOGO_URL_TTL_SECONDS = 5 * 60
/**
 * The logo policy — this domain's own, never shared with the avatar's or the library's. SVG is
 * deliberately absent: it is executable markup, and a presigned GET rendered inline would run it.
 */
const LOGO_CONTENT_TYPES = ['image/jpeg', 'image/png']
const LOGO_MAX_BYTES = 2 * 1024 * 1024

export interface CompanyServiceDeps {
  db: Db
  /** Where the logo's bytes live. Reuses the shared storage core; this domain owns its own policy. */
  storage: StoragePort
  /** The clock, injected — see the Global Constraints. */
  now: () => Date
}

/**
 * The company (tenant) as the caller's token scopes it. Today it exists for the logo; company attributes
 * become editable when the super-admin console lands.
 *
 * The logo is an embedded file reference on the company row — `(logo_key, logo_status)` — exactly like
 * the user's photo, and it reuses the same storage core. What is NOT shared is the route surface or the
 * format policy: those are duplicated per domain on purpose, so a change to the avatar's rules can never
 * silently change the logo's.
 */
export function createCompanyService({ db, storage, now }: CompanyServiceDeps) {
  const files = createStorageService(storage)

  const load = async (companyId: string) => {
    const [row] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1)
    if (!row) reject('company not found')
    return row
  }

  /** The detail as clients read it: the logo travels as a freshly presigned url, never as a key. */
  async function buildDetail(companyId: string): Promise<CompanyDetail> {
    const company = await load(companyId)
    const logoUrl =
      company.logoStatus === 'available' && company.logoKey
        ? (await files.presignRead(company.logoKey, LOGO_URL_TTL_SECONDS)).url
        : null
    return {
      company_id: company.id,
      name: company.name,
      acronym: company.acronym,
      city: company.city,
      state: company.state,
      logo_url: logoUrl,
      logo_status: company.logoStatus,
    }
  }

  return {
    detail: buildDetail,

    /**
     * Opens the logo upload lane. The SERVER mints the key under `companies/{id}/logos/`, so the client
     * cannot choose where bytes land, and the presigned PUT is bound to the validated content type.
     */
    async startLogoUpload(companyId: string, contentType: string) {
      if (!LOGO_CONTENT_TYPES.includes(contentType)) reject('unsupported media type')
      // `load` already reads the row, so the previous key (about to be overwritten) is in hand.
      const company = await load(companyId)
      const target = await files.mintUpload({
        folder: companyLogoFolder(companyId),
        contentType,
      })
      await db
        .update(companies)
        .set({ logoKey: target.key, logoStatus: 'uploading', updatedAt: now() })
        .where(eq(companies.id, companyId))
      // Delete AFTER the row points at the new key — a re-upload never accumulates orphaned objects.
      if (company.logoKey) await files.deleteObject(company.logoKey)
      return { upload_url: target.uploadUrl, expires_at: target.expiresAt.toISOString() }
    },

    /**
     * Verifies the upload landed, reading the key from the COMPANY ROW — a client-supplied key is never
     * accepted, so there is nothing to spoof. Absent, empty or over the cap → `failed`.
     */
    async completeLogoUpload(companyId: string): Promise<CompanyDetail> {
      const company = await load(companyId)
      if (!company.logoKey) reject('media not found', 'no logo upload was opened')
      const object = await files.verifyObject(company.logoKey)
      const landed = object !== null && object.size > 0 && object.size <= LOGO_MAX_BYTES
      await db
        .update(companies)
        .set({ logoStatus: landed ? 'available' : 'failed', updatedAt: now() })
        .where(eq(companies.id, companyId))
      // A landed-but-rejected object (empty or over the cap) is an orphan once the row is `failed` — remove
      // it. Nothing to delete when it never landed (`object` is null).
      if (!landed && object !== null) await files.deleteObject(company.logoKey)
      return buildDetail(companyId)
    },

    /** Clears the logo and removes the object. Idempotent: no logo is already the desired end state. */
    async deleteLogo(companyId: string): Promise<void> {
      const company = await load(companyId)
      if (!company.logoKey) return
      await db
        .update(companies)
        .set({ logoKey: null, logoStatus: null, updatedAt: now() })
        .where(eq(companies.id, companyId))
      await files.deleteObject(company.logoKey)
    },
  }
}

export type CompanyService = ReturnType<typeof createCompanyService>
