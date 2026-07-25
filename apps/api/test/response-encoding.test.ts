import { describe, expect, it } from 'vitest'
import type { Db } from '../src/modules/catalog/repository'
import { buildApp } from '../src/server'
import { AUTH_FIXTURE } from './support/auth'

/**
 * A response schema is not merely validated on the way out — `fastify-type-provider-zod`'s serializer
 * ENCODES through it (`safeEncode`), i.e. it walks the schema in the input←output direction. A
 * `.transform()` has no inverse, so a schema that normalises its input cannot serialise a response:
 * Zod raises `ZodEncodeError: Encountered unidirectional transform` and every read on that route
 * becomes a 500 — which is exactly what `GET /v1/access/members` was doing.
 *
 * The rule this test enforces is therefore a contract-design rule, not a quirk: normalisation belongs
 * to the REQUEST schema; a response schema states the shape of data that is ALREADY normalised.
 * Walking the app's own route table means a new route is covered the day it is registered, without
 * anyone remembering this file exists.
 */

const TRANSPARENT = ['innerType', 'element', 'in', 'out', 'valueType', 'keyType'] as const

/** Paths, inside `schema`, of every unidirectional transform an encode would trip over. */
function transformsIn(schema: unknown, path: string, seen = new WeakSet<object>()): string[] {
  if (!schema || typeof schema !== 'object' || seen.has(schema)) return []
  seen.add(schema)
  const def = (schema as { _zod?: { def?: Record<string, unknown> } })._zod?.def
  if (!def) return []
  if (def.type === 'transform') return [path]

  const found: string[] = []
  for (const key of TRANSPARENT) {
    if (def[key]) found.push(...transformsIn(def[key], path, seen))
  }
  for (const [name, child] of Object.entries((def.shape ?? {}) as Record<string, unknown>)) {
    found.push(...transformsIn(child, `${path}.${name}`, seen))
  }
  if (Array.isArray(def.options)) {
    for (const option of def.options) found.push(...transformsIn(option, path, seen))
  }
  return found
}

/** Every `{ method, url, status, schema }` the app has registered a response schema for. */
async function responseSchemas() {
  // No query runs while routes are being registered, so a stand-in database is enough to build the
  // whole surface — this test is about schemas, not about data.
  const app = buildApp({ db: {} as Db, ...AUTH_FIXTURE, cookieSecure: false })
  const collected: { route: string; status: string; schema: unknown }[] = []
  app.addHook('onRoute', (route) => {
    const responses = (route.schema as { response?: Record<string, unknown> } | undefined)?.response
    for (const [status, schema] of Object.entries(responses ?? {})) {
      collected.push({ route: `${route.method} ${route.url}`, status, schema })
    }
  })
  await app.ready()
  await app.close()
  return collected
}

describe('response schemas can be serialised', () => {
  it('no registered response schema contains a unidirectional transform', async () => {
    const schemas = await responseSchemas()
    // A guard over an empty list would pass forever; the surface is real, so assert it is there.
    expect(schemas.length).toBeGreaterThan(0)

    const offenders = schemas.flatMap(({ route, status, schema }) =>
      transformsIn(schema, `${route} → ${status}`),
    )
    expect(offenders).toEqual([])
  })
})
