import { reject } from '../../lib/domain-error'

/** ISO calendar day and RFC 4122 uuid — the two halves the keyset compares against typed columns. */
const DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The keyset cursor of every collection listing: a day plus a uuid, because ordering by day alone is
 * ambiguous and ordering by id alone would scramble the days. Opaque to the client (convention 6).
 *
 * Decoding REFUSES garbage rather than passing it to the driver — a mistyped cursor is a 400, not the
 * 500 that an unparsable value produces once it reaches postgres. BOTH halves are checked for that
 * reason: the query casts them to `date` and `uuid`, and postgres rejects either one the same way.
 */
export const encodeCursor = (date: string, id: string): string => `${date}|${id}`

export function decodeCursor(cursor: string): { date: string; id: string } {
  const parts = cursor.split('|')
  const [date, id] = parts
  if (parts.length !== 2 || !date || !id || !DATE.test(date) || !UUID.test(id)) {
    reject('validation failed', 'invalid cursor')
  }
  return { date, id }
}
