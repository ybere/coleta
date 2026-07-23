import { z } from 'zod'
import { uuidV7 } from '../common/ids'

/**
 * The three kinds of binary the system stores. Matches the `media_type` pgEnum in the API schema
 * exactly — this is the single source of truth for the union.
 */
export const mediaType = z.enum(['photo', 'audio', 'video'])
export type MediaType = z.infer<typeof mediaType>

/**
 * POST /v1/media/assets — registers a media asset. The CLIENT generates `id` (UUIDv7) at capture and it
 * IS the media id: re-posting the same id answers 200 with the existing asset, never a duplicate
 * (ADR-0008). `name` is present only when the asset is curated into the Library; a driver's evidence
 * photo is the same aggregate created without a name.
 *
 * The bytes are NOT part of this command — they travel later, out-of-band, through the upload lane. The
 * asset exists as `pending` the moment this returns, so a business command (`quality/submit`,
 * `auth/update-profile`) can reference the `media_id` even before the byte uploads.
 */
export const createMediaAsset = z.object({
  id: uuidV7,
  type: mediaType,
  name: z.string().min(1).optional(),
})
export type CreateMediaAsset = z.infer<typeof createMediaAsset>

/** PATCH /v1/media/assets/{id} — curates/renames the asset's Library label. Idempotent by value. */
export const patchMediaAsset = z.object({
  name: z.string().min(1),
})
export type PatchMediaAsset = z.infer<typeof patchMediaAsset>

/**
 * POST /v1/media/assets/{id}/uploads — opens the upload lane for an asset's bytes. The declared
 * `content_type` and `size` are validated against the per-type policy (MIME allowlist, size cap) BEFORE
 * a presigned URL is minted, so an oversized or wrong-typed upload is refused up front; the actual size
 * is re-verified server-side at completion.
 */
export const startUpload = z.object({
  content_type: z.string().min(1),
  size: z.number().int().positive(),
})
export type StartUpload = z.infer<typeof startUpload>
