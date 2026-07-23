import type {
  CreateMediaAsset,
  MediaType,
  PatchMediaAsset,
  StartUpload,
  UploadGrant,
} from '@coleta/contracts'
import { reject } from '../../lib/domain-error'
import type { PresignedUrl, StoragePort } from './port'
import { storageKey } from './port'
import type { Db } from './repository'
import { mediaRepository } from './repository'

/**
 * Same idempotency contract as catalog: `created: false` means the id already existed, so the route
 * answers 200 with the existing asset instead of 201 — a retried registration from the offline outbox is
 * a success, not a conflict (ADR-0008).
 */
export interface CreateOutcome {
  created: boolean
}

const MB = 1024 * 1024
/** ~1h — the contract's `expires_at`. On expiry the client re-opens the lane (same id) for a fresh URL. */
const UPLOAD_URL_TTL_SECONDS = 60 * 60
/** Short-lived: the `/content` redirect is followed immediately by the browser/app. */
const DOWNLOAD_URL_TTL_SECONDS = 5 * 60

/**
 * Per-type upload policy (contract defaults): the MIME allowlist bounds the presigned PUT's Content-Type
 * and `maxSize` caps the bytes. Declared size is checked up front; the REAL size is re-checked from the
 * storage HEAD at completion, so a client that under-declares still lands in `failed`.
 */
const POLICY: Record<MediaType, { maxSize: number; contentTypes: string[] }> = {
  photo: { maxSize: 10 * MB, contentTypes: ['image/jpeg', 'image/png'] },
  audio: { maxSize: 25 * MB, contentTypes: ['audio/mp4', 'audio/mpeg'] },
  video: { maxSize: 200 * MB, contentTypes: ['video/mp4', 'video/quicktime'] },
}

/**
 * Media write side. The bytes never pass through here: `startUpload` mints a presigned PUT and
 * `completeUpload` verifies the object with a HEAD — the API's only two contacts with storage besides
 * delete. The tenant (`companyId`) always comes from the caller, never the URL or body. Refusals are
 * thrown (`reject`) and become RFC 9457 responses.
 */
export function createMediaService(deps: { db: Db; storage: StoragePort }) {
  const { storage } = deps
  const repo = mediaRepository(deps.db)

  return {
    /** Registers a `pending` asset. A known id is not created again (idempotent). */
    async createAsset(companyId: string, cmd: CreateMediaAsset): Promise<CreateOutcome> {
      if (await repo.findAsset(companyId, cmd.id)) return { created: false }
      await repo.insertAsset({
        id: cmd.id,
        companyId,
        type: cmd.type,
        status: 'pending',
        name: cmd.name ?? null,
      })
      return { created: true }
    },

    /**
     * Opens the upload lane: validates the declared bytes against the per-type policy, mints a presigned
     * PUT, and moves the asset to `uploading`. Re-opening after expiry is just another call (same id).
     */
    async startUpload(companyId: string, id: string, body: StartUpload): Promise<UploadGrant> {
      const asset = await repo.findAsset(companyId, id)
      if (!asset) reject('media not found')
      const policy = POLICY[asset.type]
      if (!policy.contentTypes.includes(body.content_type)) reject('unsupported media type')
      if (body.size > policy.maxSize) reject('media too large')

      const grant = await storage.createUploadUrl({
        key: storageKey(companyId, id),
        contentType: body.content_type,
        expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
      })
      await repo.updateAsset(companyId, id, {
        status: 'uploading',
        contentType: body.content_type,
        size: body.size,
      })
      return { url: grant.url, expires_at: grant.expiresAt.toISOString() }
    },

    /**
     * The reconciliation step (Q2): the API never saw the bytes, so it HEADs the object. Present and
     * within the cap → `available` (recording the VERIFIED size, not the declared one). Absent, empty, or
     * over the cap → `failed`. Idempotent: re-completing an available asset just re-verifies it.
     */
    async completeUpload(companyId: string, id: string): Promise<void> {
      const asset = await repo.findAsset(companyId, id)
      if (!asset) reject('media not found')
      const object = await storage.statObject({ key: storageKey(companyId, id) })
      const policy = POLICY[asset.type]
      if (!object || object.size === 0 || object.size > policy.maxSize) {
        await repo.updateAsset(companyId, id, { status: 'failed' })
        return
      }
      await repo.updateAsset(companyId, id, {
        status: 'available',
        contentType: object.contentType,
        size: object.size,
        uploadedAt: new Date(),
      })
    },

    /** Curates the Library label. Idempotent by value. */
    async patchName(companyId: string, id: string, patch: PatchMediaAsset): Promise<void> {
      const updated = await repo.updateAsset(companyId, id, { name: patch.name })
      if (!updated) reject('media not found')
    },

    /**
     * Removes the row and the stored object. The "block if used by a route" guard is a SEAM: Routes do
     * not reference `media_id` yet, so there is nothing to block on. It lands (as a 409 `media_in_use`)
     * with the Routes integration, mirroring catalog's `localityReferencedByRoutes`.
     */
    async deleteAsset(companyId: string, id: string): Promise<void> {
      const asset = await repo.findAsset(companyId, id)
      if (!asset) reject('media not found')
      await repo.deleteAsset(companyId, id)
      await storage.deleteObject({ key: storageKey(companyId, id) })
    },

    /** A short-lived presigned GET for serving `/content`. An asset without landed bytes has none. */
    async downloadUrl(companyId: string, id: string): Promise<PresignedUrl> {
      const asset = await repo.findAsset(companyId, id)
      if (asset?.status !== 'available') reject('media not found')
      return storage.createDownloadUrl({
        key: storageKey(companyId, id),
        expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS,
      })
    },
  }
}

export type MediaService = ReturnType<typeof createMediaService>
