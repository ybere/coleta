import { z } from 'zod'

/**
 * The phone is the ONLY credential in this system — there is no email and no password. It is therefore
 * a value object, not a loose string, and it is stored split so that lookups never depend on formatting.
 *
 * Normalisation happens HERE, not in the clients: the same real-world phone must never produce two
 * distinct users, and the schema is the one place API, SDK, seed CLI and every client share. Clients
 * strip separators; this contract strips the carrier-prefix leading zeros ("011 98765-4321" and
 * "11 98765-4321" are the same phone) and enforces E.164's 15-digit total cap across both fields.
 *
 * Hence the pair below. `phone` NORMALISES, so it belongs to requests; `phoneValue` describes the
 * already-normalised value, so it is what a response carries. They are not interchangeable: the API
 * ENCODES a response through its schema, and a `.transform()` has no inverse — putting `phone` in a
 * response is a 500 on every read of that route, not a stricter check.
 */

const countryCode = z
  .string()
  .regex(/^\+[1-9]\d{0,2}$/, 'country code must be + followed by 1-3 digits, no leading zero')

/** What a number looks like once the carrier-prefix zeros are gone — the stored form. */
const significantNumber = z
  .string()
  .regex(/^[1-9]\d{7,14}$/, 'number must be 8-15 significant digits')

/** E.164 caps country code and number TOGETHER at 15 digits — neither field can check that alone. */
const withinE164 = (p: { country_code: string; number: string }, ctx: z.RefinementCtx) => {
  if (p.country_code.length - 1 + p.number.length > 15) {
    ctx.addIssue({
      code: 'custom',
      message: 'country code + number must not exceed 15 digits (E.164)',
      path: ['number'],
    })
  }
}

/** A phone as it is STORED and read back: validated, never rewritten. This is what responses carry. */
export const phoneValue = z
  .object({ country_code: countryCode, number: significantNumber })
  .superRefine(withinE164)

/** A phone as it ARRIVES: separators already stripped by the client, leading zeros stripped here. */
export const phone = z
  .object({
    country_code: countryCode,
    number: z
      .string()
      .regex(/^\d{1,15}$/, 'number must be 1-15 digits, no separators')
      .transform((n) => n.replace(/^0+/, ''))
      .pipe(significantNumber),
  })
  .superRefine(withinE164)

export type Phone = z.infer<typeof phone>
