/**
 * The ONE place the object-store layout is written down. Every domain asks for its folder here, and
 * `mintUpload` appends `<uuidv7>.<ext>` — so the unique part is generated centrally and no caller can
 * forget it, while the readable part lives in exactly one file that can be changed wholesale.
 *
 *   users/<user_id>/photos/<uuidv7>.<ext>
 *   companies/<company_id>/logos/<uuidv7>.<ext>
 *   companies/<company_id>/medias/<uuidv7>.<ext>
 *   companies/<company_id>/evidences/<yyyy>/<mm>/<uuidv7>.<ext>
 *
 * OWNER-FIRST, deliberately. `users/` and `companies/` are the two ownership roots of the domain —
 * identity is cross-company, everything else belongs to a tenant — so `companies/<id>/` is a SINGLE
 * prefix holding everything a tenant owns. Offboarding, export and per-tenant usage are then one
 * operation instead of a full-bucket scan. The date partition survives where volume actually needs it
 * (evidences), bounding listings and making bulk work by period cheap.
 *
 * Known cost of owner-first: S3 lifecycle rules match a LITERAL prefix, so "expire evidences older than
 * N" is not one rule — it needs object tags (lifecycle by tag) or a rule per tenant. Accepted, because
 * tenant deletion/export is a legal deadline and prefix-scanning for it is worse.
 *
 * Readable keys are safe here ONLY because the bucket is private and every read is presigned: guessing a
 * key grants nothing, the signature is what authorises. Publishing the bucket would break that premise.
 */

/** Zero-padded UTC month. UTC, not local time, so a key never depends on the server's timezone. */
const utcMonth = (at: Date): string => String(at.getUTCMonth() + 1).padStart(2, '0')

/** The profile photo hangs off the USER: identity is cross-company, so it is not under any tenant. */
export const userPhotoFolder = (userId: string): string => `users/${userId}/photos`

export const companyLogoFolder = (companyId: string): string => `companies/${companyId}/logos`

/** The curated media library of one company. */
export const companyMediaFolder = (companyId: string): string => `companies/${companyId}/medias`

/**
 * Driver evidence — the only folder expected to grow without bound, hence the date partition. Used by
 * the quality slice when it lands; the layout lives here so all four paths stay reviewable together.
 */
export const companyEvidenceFolder = (companyId: string, at: Date): string =>
  `companies/${companyId}/evidences/${at.getUTCFullYear()}/${utcMonth(at)}`

/**
 * The single mime→extension map. The extension is derived from the ALREADY-VALIDATED content type and
 * never from a client-supplied filename — that is how a store ends up serving `.html` or a traversal.
 * Each domain's format allowlist must be a subset of these keys.
 */
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
}

/**
 * Throws rather than falling back to `.bin`: an unmapped type means a domain's allowlist drifted from
 * this map, which is a programming error to fix, not a user error to report.
 */
export function extensionFor(contentType: string): string {
  const extension = EXTENSIONS[contentType]
  if (!extension) {
    throw new Error(`no file extension mapped for content type '${contentType}'`)
  }
  return extension
}
