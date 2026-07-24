import { z } from 'zod'

/**
 * The lifecycle of a stored file's bytes, decoupled from whatever domain row references it. A file
 * reference is the embedded pair `(key, status)`: the status ALWAYS travels with a key. Shared by the
 * media library and the profile photo, and matches the `media_status` pgEnum.
 *
 * `pending` (registered, no upload opened) → `uploading` (lane open, bytes in flight) →
 * `available` (verified in storage) | `failed` (verification found no/short object).
 */
export const mediaStatus = z.enum(['pending', 'uploading', 'available', 'failed'])
export type MediaStatus = z.infer<typeof mediaStatus>
