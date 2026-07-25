import {
  type CreateMediaAsset,
  createMediaAsset,
  type MediaAsset,
  type MediaAssetsClientQuery,
  type MediaAssetsResult,
  mediaAsset,
  mediaAssetsClientQuery,
  mediaAssetsResult,
  type PatchMediaAsset,
  patchMediaAsset,
  type StartUpload,
  startUpload,
  type UploadGrant,
  uploadGrant,
} from '@coleta/contracts'
import type { Http } from './http'

/**
 * The media library client. The tenant is implicit in the access token; ids are the client-generated
 * UUIDv7 that IS the media id. NOTE: the upload grant here exposes the presigned PUT as `url` (the avatar
 * and logo grants call it `upload_url`) — `uploadAsset` reads the right field so callers never see the seam.
 */
export function createMediaClient(http: Http) {
  return {
    /** The Library (admin-scoped, cursor-paginated); `type`/`search` filter, `cursor`/`limit` page. */
    list: (query: MediaAssetsClientQuery = {}): Promise<MediaAssetsResult> =>
      http.get('/v1/media/assets', mediaAssetsClientQuery.parse(query), mediaAssetsResult),

    get: (id: string): Promise<MediaAsset> =>
      http.get(`/v1/media/assets/${id}`, undefined, mediaAsset),

    /** Idempotent by the client-generated `id`: re-creating the same id returns the existing asset. */
    create: (cmd: CreateMediaAsset): Promise<MediaAsset> =>
      http.post('/v1/media/assets', createMediaAsset.parse(cmd), mediaAsset),

    startUpload: (id: string, cmd: StartUpload): Promise<UploadGrant> =>
      http.post(`/v1/media/assets/${id}/uploads`, startUpload.parse(cmd), uploadGrant),

    completeUpload: (id: string): Promise<MediaAsset> =>
      http.post(`/v1/media/assets/${id}/completion`, undefined, mediaAsset),

    patch: (id: string, cmd: PatchMediaAsset): Promise<MediaAsset> =>
      http.patch(`/v1/media/assets/${id}`, patchMediaAsset.parse(cmd), mediaAsset),

    remove: (id: string): Promise<void> => http.del(`/v1/media/assets/${id}`),

    /**
     * Upload an existing asset's bytes: declare the size for the policy check, PUT straight to storage,
     * then verify. The asset must already exist (`create` first) — the `id` IS the media id.
     */
    async uploadAsset(
      id: string,
      body: Blob | ArrayBuffer,
      contentType: string,
    ): Promise<MediaAsset> {
      const size = body instanceof Blob ? body.size : body.byteLength
      const grant = await http.post(
        `/v1/media/assets/${id}/uploads`,
        startUpload.parse({ content_type: contentType, size }),
        uploadGrant,
      )
      await http.putBytes(grant.url, body, contentType)
      return http.post(`/v1/media/assets/${id}/completion`, undefined, mediaAsset)
    },
  }
}
export type MediaClient = ReturnType<typeof createMediaClient>
