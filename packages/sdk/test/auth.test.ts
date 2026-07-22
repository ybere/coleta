import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSdk } from '../src'

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A 202/204 carries no body — the SDK must not try to read one. */
const noContent = (status = 202) => new Response(null, { status })

const problemResponse = (code: string, status: number) =>
  new Response(JSON.stringify({ type: `/errors/${code}`, title: code, status, code }), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  })

const ID = '01890a5d-ac96-774b-bcce-b302099a8057'
const PHONE = { country_code: '+55', number: '11987654321' }

describe('sdk.auth', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('creates an OTP at the collection path, and reads no body from the 202', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(noContent())
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.requestOtp({ phone: PHONE })

    expect(fetchSpy.mock.calls[0]?.[0]).toBe('http://api.test/v1/auth/otp')
  })

  it('surfaces the cooldown as a thrown SdkError carrying the code', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(problemResponse('cooldown', 429))
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    // The reason used to ride inside a 200 body, where a caller could forget to look at it.
    await expect(sdk.auth.requestOtp({ phone: PHONE })).rejects.toMatchObject({
      status: 429,
      code: 'cooldown',
    })
  })

  it('validates the input locally before it reaches the network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    // A 5-digit code cannot be right, and there is no reason to spend a round trip discovering that.
    await expect(sdk.auth.confirmOtp({ phone: PHONE, code: '12345' })).rejects.toThrow()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('stores the access token and the company after issuing a token', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ access_token: 'fresh', expires_in: 900, company_id: ID, roles: ['admin'] }),
    )
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.issueAccessToken({ company_id: ID })

    expect(sdk.tokens.getAccessToken()).toBe('fresh')
    expect(sdk.tokens.getCompanyId()).toBe(ID)
  })

  it('stores the session token when the API returns one (native)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ session_token: 'opaque', companies: [] }),
    )
    const sdk = createSdk({ baseUrl: 'http://api.test', clientType: 'native' })

    await sdk.auth.confirmOtp({ phone: PHONE, code: '123456' })

    expect(sdk.tokens.getSessionToken()).toBe('opaque')
  })

  it('stores no session token on the web — there is none in the body, only a cookie', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ companies: [] }))
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.confirmOtp({ phone: PHONE, code: '123456' })

    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })

  it('DELETEs the session and clears both tokens', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(noContent(204))
    const sdk = createSdk({ baseUrl: 'http://api.test' })
    sdk.tokens.setAccessToken('a')
    sdk.tokens.setSessionToken('s')

    await sdk.auth.endSession({ scope: 'all' })

    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit]
    // The scope rides in the querystring: a DELETE with a body is poorly supported.
    expect(url).toBe('http://api.test/v1/auth/sessions/current?scope=all')
    expect(init.method).toBe('DELETE')

    expect(sdk.tokens.getAccessToken()).toBeUndefined()
    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })

  it('clears the tokens even when end-session fails on the wire — logout must never be refused', async () => {
    // Another tab may have revoked the session first (the server answers 401), or the network may be
    // down. Locally, the user asked to leave: the client-side state is dropped no matter what.
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      problemResponse('invalid or expired session', 401),
    )
    const sdk = createSdk({ baseUrl: 'http://api.test' })
    sdk.tokens.setAccessToken('a')
    sdk.tokens.setSessionToken('s')

    await expect(sdk.auth.endSession()).rejects.toMatchObject({ status: 401 })

    expect(sdk.tokens.getAccessToken()).toBeUndefined()
    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })
})
