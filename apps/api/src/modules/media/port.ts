/**
 * The seam between the media slice and "where the bytes physically live".
 *
 * Unlike the messaging port (ADR-0006), there is NOT a dev stub and a prod provider behind this: MinIO
 * is S3-compatible, so ONE S3 implementation serves both, differing only by endpoint. The port exists
 * for a different reason — TESTABILITY and SDK containment: the media service takes this interface, so
 * its unit/integration tests inject an in-memory fake and never boot MinIO, and the `@aws-sdk/client-s3`
 * client never leaks into the service layer (the same discipline `createDb(config.database)` gives the
 * repositories). See CLAUDE.md "Configuration".
 *
 * The API never sees the bytes: uploads and downloads are presigned URLs the client uses directly
 * against storage. The server's only contact with the object is `statObject` (the completion HEAD that
 * verifies an upload actually landed) and `deleteObject`.
 */

/** What a HEAD found: the object exists with this size and content type. `null` means it is absent. */
export interface StoredObject {
  size: number
  contentType: string
}

export interface PresignedUrl {
  url: string
  expiresAt: Date
}

export interface StoragePort {
  /**
   * A presigned PUT the client uploads bytes to directly. The URL is bound to `contentType`, so a PUT
   * with a mismatching `Content-Type` header is refused by storage — content-type enforcement without
   * the API ever touching the byte stream.
   */
  createUploadUrl(input: {
    key: string
    contentType: string
    expiresInSeconds: number
  }): Promise<PresignedUrl>

  /** The completion-time verification: does the object exist, and how big is it really? */
  statObject(input: { key: string }): Promise<StoredObject | null>

  /** A short-lived presigned GET the client is redirected to when serving `/content`. */
  createDownloadUrl(input: { key: string; expiresInSeconds: number }): Promise<PresignedUrl>

  deleteObject(input: { key: string }): Promise<void>
}

/** The object key is tenant-scoped by construction: no cross-company read can guess another's path. */
export function storageKey(companyId: string, mediaId: string): string {
  return `${companyId}/${mediaId}`
}

/**
 * A port that throws on any use. `buildApp` falls back to it when no storage is configured, so the media
 * ROUTES still register (the response-encoding test covers them the day they exist) while any media
 * ENDPOINT reached without a real store fails loudly instead of silently misbehaving. `start()` always
 * passes the real S3 port; test suites that don't exercise media endpoints never call these methods.
 */
export const unconfiguredStorage: StoragePort = {
  createUploadUrl: () => Promise.reject(new Error('storage not configured')),
  statObject: () => Promise.reject(new Error('storage not configured')),
  createDownloadUrl: () => Promise.reject(new Error('storage not configured')),
  deleteObject: () => Promise.reject(new Error('storage not configured')),
}
