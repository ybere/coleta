import type {
  CreateMediaAsset,
  MediaType,
  PatchMediaAsset,
  StartUpload,
  UploadGrant,
} from '@coleta/contracts'
import { reject } from '../../lib/domain-error'
import { companyMediaFolder } from '../../storage/keys'
import type { StorageService } from '../../storage/service'
import type { Db } from './repository'
import { mediaRepository } from './repository'

/**
 * Same idempotency contract as catalog: `created: false` means the id already existed, so the route
 * answers 200 with the existing item instead of 201 — a retried registration from the offline outbox is
 * a success, not a conflict (ADR-0008).
 */
export interface CreateOutcome {
  created: boolean
}

const MB = 1024 * 1024
/** Short-lived: the `/content` redirect is followed immediately by the browser/app. */
const DOWNLOAD_URL_TTL_SECONDS = 5 * 60

/**
 * Per-type upload policy for the LIBRARY (contract defaults). Deliberately NOT shared with other
 * domains' upload rules — each domain owns its own format/size policy so they can diverge without
 * coupling (the profile photo has its own, in the auth module).
 */
const POLICY: Record<MediaType, { maxSize: number; contentTypes: string[] }> = {
  photo: { maxSize: 10 * MB, contentTypes: ['image/jpeg', 'image/png'] },
  audio: { maxSize: 25 * MB, contentTypes: ['audio/mp4', 'audio/mpeg'] },
  video: { maxSize: 200 * MB, contentTypes: ['video/mp4', 'video/quicktime'] },
}

/**
 * The company media library's write side. The bytes never pass through here: `startUpload` mints a key
 * plus a presigned PUT and `completeUpload` verifies the object with a HEAD. The key is STORED on the
 * row — never derived — and the tenant (`companyId`) always comes from the caller, never the URL or body.
 */
export function createMediaService(deps: { db: Db; storage: StorageService }) {
  const { storage } = deps
  const repo = mediaRepository(deps.db)

  return {
    /** Registers a `pending` library item. A known id is not created again (idempotent). */
    async createItem(companyId: string, cmd: CreateMediaAsset): Promise<CreateOutcome> {
      if (await repo.findItem(companyId, cmd.id)) return { created: false }
      await repo.insertItem({
        id: cmd.id,
        companyId,
        type: cmd.type,
        status: 'pending',
        name: cmd.name ?? null,
      })
      return { created: true }
    },

    /**
     * Opens the upload lane: validates the declared bytes against the per-type policy, mints a KEY plus a
     * presigned PUT, and stores both the key and `uploading`. Re-opening after expiry mints a fresh key.
     */
    async startUpload(companyId: string, id: string, body: StartUpload): Promise<UploadGrant> {
      const item = await repo.findItem(companyId, id)
      if (!item) reject('media not found')
      const policy = POLICY[item.type]
      if (!policy.contentTypes.includes(body.content_type)) reject('unsupported media type')
      if (body.size > policy.maxSize) reject('media too large')

      const target = await storage.mintUpload({
        folder: companyMediaFolder(companyId),
        contentType: body.content_type,
      })
      // Re-opening the lane (e.g. after the presigned URL expired) mints a FRESH key, orphaning whatever
      // the previous attempt may have left. Delete it before overwriting, so a re-upload never accumulates.
      if (item.key) await storage.deleteObject(item.key)
      await repo.updateItem(companyId, id, {
        status: 'uploading',
        key: target.key,
        contentType: body.content_type,
        size: body.size,
      })
      return { url: target.uploadUrl, expires_at: target.expiresAt.toISOString() }
    },

    /**
     * The reconciliation step: the API never saw the bytes, so it HEADs the object at the STORED key
     * (never one supplied by a client). Present and within the cap → `available` with the VERIFIED size.
     * Absent, empty, or over the cap → `failed`. Idempotent.
     */
    async completeUpload(companyId: string, id: string): Promise<void> {
      const item = await repo.findItem(companyId, id)
      if (!item) reject('media not found')
      if (!item.key) reject('media not found', 'no upload was opened for this item')
      const object = await storage.verifyObject(item.key)
      const policy = POLICY[item.type]
      if (!object || object.size === 0 || object.size > policy.maxSize) {
        // An object that DID land but is empty or over the cap is an orphan the moment we fail the row —
        // remove it here (nothing to delete when it never landed, i.e. `object` is null).
        if (object) await storage.deleteObject(item.key)
        await repo.updateItem(companyId, id, { status: 'failed' })
        return
      }
      await repo.updateItem(companyId, id, {
        status: 'available',
        contentType: object.contentType,
        size: object.size,
        uploadedAt: new Date(),
      })
    },

    /** Curates the Library label. Idempotent by value. */
    async patchName(companyId: string, id: string, patch: PatchMediaAsset): Promise<void> {
      const updated = await repo.updateItem(companyId, id, { name: patch.name })
      if (!updated) reject('media not found')
    },

    /**
     * Removes the row and the stored object. The "block if used by a route" guard is a SEAM: Routes do
     * not reference media yet, so there is nothing to block on. It lands (as a 409 `media_in_use`) with
     * the Routes integration, mirroring catalog's `localityReferencedByRoutes`.
     */
    async deleteItem(companyId: string, id: string): Promise<void> {
      const item = await repo.findItem(companyId, id)
      if (!item) reject('media not found')
      await repo.deleteItem(companyId, id)
      if (item.key) await storage.deleteObject(item.key)
    },

    /** A short-lived presigned GET for serving `/content`. An item without landed bytes has none. */
    async downloadUrl(companyId: string, id: string): Promise<{ url: string; expiresAt: Date }> {
      const item = await repo.findItem(companyId, id)
      if (item?.status !== 'available' || !item.key) reject('media not found')
      return storage.presignRead(item.key, DOWNLOAD_URL_TTL_SECONDS)
    },
  }
}

export type MediaService = ReturnType<typeof createMediaService>
