import { z } from 'zod'
import { uuidV7 } from './ids'

/**
 * The path parameter of every `/{id}` route. The id is in the URL now, never in the body — a resource
 * that could be named twice could be named inconsistently.
 */
export const resourceParams = z.object({ id: uuidV7 })
export type ResourceParams = z.infer<typeof resourceParams>

/**
 * The body of every `/{id}/active` sub-resource: producers, localities and memberships all soft
 * delete/restore through the same shape, so the SDK has one grammar instead of three.
 */
export const setActive = z.object({ active: z.boolean() })
export type SetActive = z.infer<typeof setActive>

/**
 * The 201 body of a creation that has no detail representation to return yet — today only an invite,
 * which nothing can GET. Where a detail query exists (producers, localities, routes), the POST answers
 * with the resource itself instead, so the client needs no follow-up read.
 */
export const createdResource = z.object({ id: uuidV7 })
export type CreatedResource = z.infer<typeof createdResource>
