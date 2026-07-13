import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSdk } from '../src'

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const ID = '01890a5d-ac96-774b-bcce-b302099a8057'
const PHONE = { country_code: '+55', number: '11987654321' }

describe('sdk.auth', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('posts request-otp to the right path', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ status: 'accepted' }))
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.requestOtp({ id: ID, phone: PHONE })

    expect(fetchSpy.mock.calls[0]?.[0]).toBe('http://api.test/v1/auth/request-otp')
  })

  it('validates the input locally before it reaches the network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    // A 5-digit code cannot be right, and there is no reason to spend a round trip discovering that.
    await expect(sdk.auth.confirmOtp({ id: ID, phone: PHONE, code: '12345' })).rejects.toThrow()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('stores the access token and the company after issuing a token', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ access_token: 'fresh', expires_in: 900, company_id: ID, roles: ['admin'] }),
    )
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.issueAccessToken({ id: ID, company_id: ID })

    expect(sdk.tokens.getAccessToken()).toBe('fresh')
    expect(sdk.tokens.getCompanyId()).toBe(ID)
  })

  it('stores the session token when the API returns one (native)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ session_token: 'opaque', companies: [] }),
    )
    const sdk = createSdk({ baseUrl: 'http://api.test', clientType: 'native' })

    await sdk.auth.confirmOtp({ id: ID, phone: PHONE, code: '123456' })

    expect(sdk.tokens.getSessionToken()).toBe('opaque')
  })

  it('stores no session token on the web — there is none in the body, only a cookie', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ companies: [] }))
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.confirmOtp({ id: ID, phone: PHONE, code: '123456' })

    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })

  it('clears both tokens on end-session', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ status: 'accepted' }))
    const sdk = createSdk({ baseUrl: 'http://api.test' })
    sdk.tokens.setAccessToken('a')
    sdk.tokens.setSessionToken('s')

    await sdk.auth.endSession({ id: ID, scope: 'current' })

    expect(sdk.tokens.getAccessToken()).toBeUndefined()
    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })

  it('clears the tokens even when end-session fails on the wire — logout must never be refused', async () => {
    // Another tab may have revoked the session first (the server answers 401), or the network may be
    // down. Locally, the user asked to leave: the client-side state is dropped no matter what.
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ message: 'no session' }, 401))
    const sdk = createSdk({ baseUrl: 'http://api.test' })
    sdk.tokens.setAccessToken('a')
    sdk.tokens.setSessionToken('s')

    await expect(sdk.auth.endSession({ id: ID, scope: 'current' })).rejects.toMatchObject({
      status: 401,
    })

    expect(sdk.tokens.getAccessToken()).toBeUndefined()
    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })
})
