import { z } from 'zod'
import { cursorParams, paginated } from '../common/envelope'
import { uuidV7 } from '../common/ids'
import { mediaType } from './commands'

/**
 * The lifecycle of an asset's bytes, decoupled from the business command that references it. The command
 * never waits on the upload — the UI shows this status separately. Matches the `media_status` pgEnum.
 *
 * `pending` (registered, no upload opened) → `uploading` (lane open, bytes in flight) →
 * `available` (verified in storage) | `failed` (verification found no/short object).
 */
export const mediaStatus = z.enum(['pending', 'uploading', 'available', 'failed'])
export type MediaStatus = z.infer<typeof mediaStatus>

// --- GET /v1/media/assets (list / Library) ---
export const mediaAssetsQuery = cursorParams.extend({
  type: mediaType.optional(),
  search: z.string().optional(),
})
export type MediaAssetsQuery = z.infer<typeof mediaAssetsQuery>

/**
 * One asset as read. `name` is present only for curated (Library) assets. `content_type`/`size`/
 * `uploaded_at` are absent until the upload is verified. Dates are ISO strings — a response schema is
 * ENCODED, so the query layer serialises the Date before it reaches here (ADR-0008).
 *
 * NOTE (seam): `used_by_routes_count`, `duration`, `thumbnail` and `tags` are deliberately absent in
 * this slice — the first two need Routes to reference `media_id`, the last two need a processing
 * pipeline. They join this DTO when those slices land.
 */
export const mediaAsset = z.object({
  media_id: uuidV7,
  type: mediaType,
  status: mediaStatus,
  name: z.string().optional(),
  content_type: z.string().optional(),
  size: z.number().int().nonnegative().optional(),
  uploaded_at: z.string().optional(),
})
export type MediaAsset = z.infer<typeof mediaAsset>

export const mediaAssetsResult = paginated(mediaAsset)
export type MediaAssetsResult = z.infer<typeof mediaAssetsResult>

// --- client-input query schema (mirror of mediaAssetsQuery; see catalog/queries for the rationale) ---
export const mediaAssetsClientQuery = z.object({
  type: mediaType.optional(),
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.number().int().positive().max(200).optional(),
})
export type MediaAssetsClientQuery = z.infer<typeof mediaAssetsClientQuery>

/**
 * POST /v1/media/assets/{id}/uploads response — the presigned PUT the client uploads bytes to, and when
 * it expires. On expiry the client simply re-opens the lane (same `media_id`) for a fresh URL.
 */
export const uploadGrant = z.object({
  url: z.string(),
  expires_at: z.string(),
})
export type UploadGrant = z.infer<typeof uploadGrant>
