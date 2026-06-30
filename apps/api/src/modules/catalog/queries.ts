import type {
  LocalitiesQuery,
  LocalityDetail,
  localitiesResult,
  ProducerDetail,
  ProducersQuery,
  ProducersResult,
} from '@coleta/contracts'
import { and, asc, count, eq, gt, ilike, or, type SQL } from 'drizzle-orm'
import type { z } from 'zod'
import type { Db } from './repository'
import { localities, producers } from './schema'

/** `@coleta/contracts` exports the schema but not its inferred type; derive it here for the read side. */
type LocalitiesResult = z.infer<typeof localitiesResult>

/** Keyset page size when the caller omits `limit`. The schema already caps `limit` at 200. */
const DEFAULT_LIMIT = 20

/**
 * Catalog read side — a tenant-scoped query factory kept SEPARATE from the write `catalogRepository`.
 * Every method filters by `companyId` and returns the contract DTOs verbatim (no `version`/internal state
 * leaks). It reads the live `localities`/`producers` tables directly with Drizzle.
 *
 * Judgment calls (documented inline at each method):
 * - Pagination is keyset by `id` ASC (UUIDv7 ⇒ creation order); `next_cursor` is the last id of a FULL page.
 * - `unlinked` is a no-op until the routes slice exists (SEAM; see `hasRoutesReferencing` in the service).
 * - `active_total` is a UI badge counter, not pagination metadata.
 */
export function catalogQueries(db: Db) {
  return {
    /**
     * Page of producers JOINed to their locality. Filters: tenant, `search` (case-insensitive on producer
     * OR locality name), `locality_id`, `active`. `unlinked` is a no-op for now — routes don't exist yet, so
     * every producer is "unlinked" (// TODO: routes slice; mirror `hasRoutesReferencing` in the service).
     *
     * `active_total` answers "how many ACTIVE producers match this search" — it applies the SAME
     * `search`/`locality_id`/`unlinked` filters but IGNORES the `active` filter, the cursor and the limit.
     */
    async listProducers(companyId: string, query: ProducersQuery): Promise<ProducersResult> {
      const limit = query.limit ?? DEFAULT_LIMIT

      // Shared filters that both the page and the active_total counter honour (NOT the `active` flag).
      const shared: (SQL | undefined)[] = [eq(producers.companyId, companyId)]
      if (query.locality_id) shared.push(eq(producers.localityId, query.locality_id))
      if (query.search) {
        const term = `%${query.search}%`
        shared.push(or(ilike(producers.name, term), ilike(localities.name, term)))
      }
      // query.unlinked: no-op filter (// TODO: routes slice).

      const pageWhere = [...shared]
      if (query.active !== undefined) pageWhere.push(eq(producers.active, query.active))
      if (query.cursor) pageWhere.push(gt(producers.id, query.cursor))

      const rows = await db
        .select({
          producerId: producers.id,
          name: producers.name,
          active: producers.active,
          localityId: localities.id,
          localityName: localities.name,
        })
        .from(producers)
        .innerJoin(localities, eq(producers.localityId, localities.id))
        .where(and(...pageWhere))
        .orderBy(asc(producers.id))
        .limit(limit)

      const totalRows = await db
        .select({ value: count() })
        .from(producers)
        .innerJoin(localities, eq(producers.localityId, localities.id))
        .where(and(...shared, eq(producers.active, true)))

      const items = rows.map((r) => ({
        producer_id: r.producerId,
        name: r.name,
        locality: { id: r.localityId, name: r.localityName },
        active: r.active,
      }))
      const lastId = rows[rows.length - 1]?.producerId ?? null

      return {
        items,
        next_cursor: rows.length === limit ? lastId : null,
        active_total: totalRows[0]?.value ?? 0,
      }
    },

    /** Single producer JOINed to its locality, tenant-scoped. Unknown id (or other tenant) → undefined. */
    async getProducer(companyId: string, producerId: string): Promise<ProducerDetail | undefined> {
      const rows = await db
        .select({
          producer_id: producers.id,
          name: producers.name,
          locality_id: localities.id,
          locality_name: localities.name,
          phone: producers.phone,
          active: producers.active,
        })
        .from(producers)
        .innerJoin(localities, eq(producers.localityId, localities.id))
        .where(and(eq(producers.id, producerId), eq(producers.companyId, companyId)))
        .limit(1)

      const row = rows[0]
      if (!row) return undefined
      return { ...row, phone: row.phone ?? undefined }
    },

    /**
     * Page of localities. When `include_count` is set, each item carries `producers_count` — the count of
     * ALL producers in that locality (active or not), via a LEFT JOIN + GROUP BY so empty localities report 0.
     * Without `include_count` the field is omitted entirely (the UI only needs it on demand).
     */
    async listLocalities(companyId: string, query: LocalitiesQuery): Promise<LocalitiesResult> {
      const limit = query.limit ?? DEFAULT_LIMIT
      const where: (SQL | undefined)[] = [eq(localities.companyId, companyId)]
      if (query.cursor) where.push(gt(localities.id, query.cursor))

      if (query.include_count) {
        const rows = await db
          .select({
            locality_id: localities.id,
            name: localities.name,
            producersCount: count(producers.id),
          })
          .from(localities)
          // Tenant-scope the joined producers too: the "all queries tenant-scoped" invariant must hold
          // in SQL, not only via the domain-level guard that keeps localityId within one company.
          .leftJoin(
            producers,
            and(eq(producers.localityId, localities.id), eq(producers.companyId, companyId)),
          )
          .where(and(...where))
          .groupBy(localities.id)
          .orderBy(asc(localities.id))
          .limit(limit)

        const items = rows.map((r) => ({
          locality_id: r.locality_id,
          name: r.name,
          producers_count: r.producersCount,
        }))
        const lastId = rows[rows.length - 1]?.locality_id ?? null
        return { items, next_cursor: rows.length === limit ? lastId : null }
      }

      const rows = await db
        .select({ locality_id: localities.id, name: localities.name })
        .from(localities)
        .where(and(...where))
        .orderBy(asc(localities.id))
        .limit(limit)

      const items = rows.map((r) => ({ locality_id: r.locality_id, name: r.name }))
      const lastId = rows[rows.length - 1]?.locality_id ?? null
      return { items, next_cursor: rows.length === limit ? lastId : null }
    },

    /**
     * Single locality with its `linked_producers` chips — ALL producers whose `localityId` is this locality
     * (active or not), id + name. `lat`/`lng` are included intentionally for the map form. Unknown id → undefined.
     */
    async getLocality(companyId: string, localityId: string): Promise<LocalityDetail | undefined> {
      const rows = await db
        .select({
          locality_id: localities.id,
          name: localities.name,
          address: localities.address,
          lat: localities.lat,
          lng: localities.lng,
        })
        .from(localities)
        .where(and(eq(localities.id, localityId), eq(localities.companyId, companyId)))
        .limit(1)

      const loc = rows[0]
      if (!loc) return undefined

      const linked = await db
        .select({ producer_id: producers.id, name: producers.name })
        .from(producers)
        .where(and(eq(producers.companyId, companyId), eq(producers.localityId, localityId)))
        .orderBy(asc(producers.id))

      return {
        locality_id: loc.locality_id,
        name: loc.name,
        address: loc.address ?? undefined,
        lat: loc.lat ?? undefined,
        lng: loc.lng ?? undefined,
        linked_producers: linked,
      }
    },
  }
}

export type CatalogQueries = ReturnType<typeof catalogQueries>
