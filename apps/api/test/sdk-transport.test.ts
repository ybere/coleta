import type { AddressInfo } from 'node:net'
import { createSdk, SdkError } from '@coleta/sdk'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'
import { AUTH_FIXTURE } from './support/auth'

/**
 * The only test shape that can see a transport bug: a real Fastify app on a real socket, driven by the
 * real SDK. Neither suite this repo already had could — the SDK's tests stub `fetch`, so nothing ever
 * parses a content type, and the API's tests use `app.inject`, which sends no content-type header when
 * there is no payload. Both stayed green while every bodiless SDK call 400'd against a running server.
 *
 * The discriminator is which gate refuses the request. `requireSession`/`requireCompanyScope` run AFTER
 * body parsing here, so an unauthenticated bodiless call that reaches 401 proves the parser let it
 * through; one that announced `application/json` and carried nothing dies at the parser with
 * 400 FST_ERR_CTP_EMPTY_JSON_BODY and never reaches the guard.
 *
 * No handler runs (the parser or the guard rejects first), so the database is never touched and an
 * empty stub is enough — same reasoning as content-type.test.ts.
 */
describe('the SDK against a listening server', () => {
  const app = buildApp({
    db: {} as never,
    ...AUTH_FIXTURE,
    cookieSecure: false,
    corsOrigins: [],
  })
  let sdk: ReturnType<typeof createSdk>

  beforeAll(async () => {
    await app.listen({ port: 0, host: '127.0.0.1' })
    const { port } = app.server.address() as AddressInfo
    sdk = createSdk({ baseUrl: `http://127.0.0.1:${port}` })
  })

  afterAll(async () => {
    await app.close()
  })

  /** A uuidv7 that no row will ever have — the request must die at a gate, never in a handler. */
  const UUID = '01920000-0000-7000-8000-000000000000'

  const failure = async (call: Promise<unknown>): Promise<SdkError> => {
    const err = await call.then(
      () => null,
      (e: unknown) => e,
    )
    expect(err).toBeInstanceOf(SdkError)
    return err as SdkError
  }

  /** Refused by the auth guard means the body parser accepted the request — the point of every case. */
  const expectReachedTheGuard = (err: SdkError): void => {
    expect(err.problem?.detail ?? '').not.toContain('Body cannot be empty')
    expect(err.status).toBe(401)
    expect(err.code).toBe('authentication required')
  }

  it('sends a bodiless postVoid the server can parse', async () => {
    expectReachedTheGuard(await failure(sdk.access.resendInvite(UUID)))
  })

  it('sends a bodiless post the server can parse', async () => {
    // `post(path, undefined, schema)` is the larger half of this bug: it goes through `write()`, where
    // JSON.stringify(undefined) is undefined, so the request carries no body either.
    expectReachedTheGuard(await failure(sdk.collection.finalize(UUID)))
  })

  it('sends a DELETE the server can parse — this is the web logout', async () => {
    expectReachedTheGuard(await failure(sdk.auth.endSession()))
  })

  it('still announces application/json when there IS a body', async () => {
    // The regression guard on the fix itself. Dropping the header from a bodied request would make
    // Fastify answer 415 Unsupported Media Type; reaching 503 proves the JSON body was parsed and the
    // handler ran (this app is built with no messaging port).
    const err = await failure(
      sdk.auth.requestOtp({ phone: { country_code: '+55', number: '11999999999' } }),
    )
    expect(err.status).not.toBe(415)
    expect(err.status).toBe(503)
    expect(err.code).toBe('messaging unavailable')
  })
})
