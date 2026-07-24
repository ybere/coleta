import { newUuidV7 } from '../lib/ids'
import { extensionFor } from './keys'
import type { StoragePort, StoredObject } from './port'

/** ~1h — how long a client has to PUT the bytes. On expiry the caller re-opens the lane for a fresh URL. */
const UPLOAD_URL_TTL_SECONDS = 60 * 60

export interface UploadTarget {
  /** The server-minted, STORED object key. The consumer persists this alongside a status. */
  key: string
  /** The presigned PUT the client uploads bytes to directly. */
  uploadUrl: string
  expiresAt: Date
}

/**
 * The reusable storage core every domain shares. There is NO shared File entity: a file reference is the
 * embedded pair `(key, status)` on the consuming row. This service only mints keys, presigns, verifies
 * and deletes — each domain wraps it with its OWN routes and OWN format/size policy (decoupled by
 * design), then persists the returned `key` and drives the status.
 *
 * The key is MINTED here and STORED by the caller — never derived from domain ids, so the same object
 * can be referenced from a company-scoped row or a cross-company one without the path encoding a tenant.
 */
export function createStorageService(port: StoragePort) {
  return {
    /**
     * Opens an upload lane: mints a unique key inside `folder` and returns a presigned PUT bound to
     * `contentType`. The caller stores `key` (with an `uploading` status) and hands `uploadUrl` to the
     * client.
     *
     * The UUIDv7 is generated HERE, never by the folder builders — that is what makes uniqueness
     * structural instead of something a domain could forget. Its timestamp prefix also sorts a folder's
     * objects in creation order, which is what makes browsing the bucket useful. The extension comes
     * from the validated content type (see `extensionFor`), never from a client filename.
     */
    async mintUpload(input: { folder: string; contentType: string }): Promise<UploadTarget> {
      const key = `${input.folder}/${newUuidV7(new Date())}.${extensionFor(input.contentType)}`
      const grant = await port.createUploadUrl({
        key,
        contentType: input.contentType,
        expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
      })
      return { key, uploadUrl: grant.url, expiresAt: grant.expiresAt }
    },

    /** Presigns a GET for a stored key with a caller-chosen TTL (a per-domain decision). */
    async presignRead(key: string, ttlSeconds: number): Promise<{ url: string; expiresAt: Date }> {
      const grant = await port.createDownloadUrl({ key, expiresInSeconds: ttlSeconds })
      return { url: grant.url, expiresAt: grant.expiresAt }
    },

    /** The completion-time HEAD: does the object exist, and how big is it really? `null` = never landed. */
    verifyObject(key: string): Promise<StoredObject | null> {
      return port.statObject({ key })
    },

    deleteObject(key: string): Promise<void> {
      return port.deleteObject({ key })
    },
  }
}

export type StorageService = ReturnType<typeof createStorageService>
