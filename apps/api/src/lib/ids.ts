import { v7 } from 'uuid'

/**
 * UUIDv7 (RFC 9562): 48-bit unix-ms timestamp, then random. Every id the SERVER generates goes through
 * here — the contracts validate response ids as UUIDv7, so `randomUUID()` (v4) would fail response
 * serialization the first time a service answers with an id it created. Time-ordered ids also keep
 * index pages append-mostly, which is a small free win.
 *
 * `now` is a parameter, like everywhere else: no `Date.now()` inside domain logic. `{ msecs }` is the
 * `uuid` package's supported way to pin the 48-bit timestamp prefix to the injected clock.
 */
export const newUuidV7 = (now: Date): string => v7({ msecs: now.getTime() })
