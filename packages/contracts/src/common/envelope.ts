import { z } from 'zod'

/** Keyset-cursor page: items + opaque next_cursor. NO `total` (convention 6). */
export function paginated<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    items: z.array(item),
    next_cursor: z.string().nullable(),
  })
}

/** Common query params for keyset pagination. */
export const cursorParams = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
})
export type CursorParams = z.infer<typeof cursorParams>
