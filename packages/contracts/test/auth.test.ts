import { describe, expect, it } from 'vitest'
import {
  accessTokenResult,
  confirmOtp,
  confirmOtpResult,
  endSessionQuery,
  issueAccessToken,
  myCompaniesResult,
  profileResult,
  requestOtp,
} from '../src/auth'

const ID = '01890a5d-ac96-774b-bcce-b302099a8057'
const PHONE = { country_code: '+55', number: '11987654321' }

describe('requestOtp', () => {
  it('carries the phone and nothing else — there is no OTP resource to name', () => {
    expect(requestOtp.parse({ phone: PHONE })).toEqual({ phone: PHONE })
  })

  it('rejects a malformed phone', () => {
    expect(
      requestOtp.safeParse({ phone: { country_code: '55', number: '11987654321' } }).success,
    ).toBe(false)
  })
})

describe('confirmOtp', () => {
  it('accepts a 6-digit code and optional client hints', () => {
    const parsed = confirmOtp.parse({
      phone: PHONE,
      code: '123456',
      client_hints: { platform: 'Android', model: 'Moto G', mobile: true },
    })
    expect(parsed.code).toBe('123456')
    expect(parsed.client_hints?.platform).toBe('Android')
  })

  it('works without client hints', () => {
    expect(confirmOtp.parse({ phone: PHONE, code: '123456' }).client_hints).toBeUndefined()
  })

  it('rejects a 5-digit code', () => {
    expect(confirmOtp.safeParse({ phone: PHONE, code: '12345' }).success).toBe(false)
  })

  it('rejects a non-numeric code', () => {
    expect(confirmOtp.safeParse({ phone: PHONE, code: 'abc123' }).success).toBe(false)
  })
})

describe('confirmOtpResult', () => {
  it('carries the companies and omits the session token on web', () => {
    const parsed = confirmOtpResult.parse({
      companies: [{ company_id: ID, name: 'Laticínio Boa Vista', roles: ['admin'], active: true }],
    })
    expect(parsed.session_token).toBeUndefined()
    expect(parsed.companies).toHaveLength(1)
  })

  it('carries the session token on native', () => {
    const parsed = confirmOtpResult.parse({ companies: [], session_token: 'opaque-token' })
    expect(parsed.session_token).toBe('opaque-token')
  })

  it('accepts zero companies — a user with no membership is legitimate', () => {
    expect(confirmOtpResult.parse({ companies: [] }).companies).toEqual([])
  })
})

describe('issueAccessToken', () => {
  it('takes the company to scope the token to', () => {
    expect(issueAccessToken.parse({ company_id: ID }).company_id).toBe(ID)
  })

  it('requires the company — there is no implicit emission', () => {
    expect(issueAccessToken.safeParse({}).success).toBe(false)
  })
})

describe('accessTokenResult', () => {
  it('returns the token, its expiry and the roles it carries', () => {
    const parsed = accessTokenResult.parse({
      access_token: 'jwt',
      expires_in: 900,
      company_id: ID,
      roles: ['admin', 'driver'],
    })
    expect(parsed.expires_in).toBe(900)
    expect(parsed.roles).toEqual(['admin', 'driver'])
  })

  it('rejects an unknown role', () => {
    const bad = { access_token: 'jwt', expires_in: 900, company_id: ID, roles: ['owner'] }
    expect(accessTokenResult.safeParse(bad).success).toBe(false)
  })
})

describe('endSessionQuery', () => {
  it('defaults the scope to the current session', () => {
    expect(endSessionQuery.parse({}).scope).toBe('current')
  })

  it('accepts the global logout scope', () => {
    expect(endSessionQuery.parse({ scope: 'all' }).scope).toBe('all')
  })

  it('rejects a scope nobody defined', () => {
    expect(endSessionQuery.safeParse({ scope: 'everywhere' }).success).toBe(false)
  })
})

describe('profileResult', () => {
  it('carries identity plus the roles of the current token', () => {
    const parsed = profileResult.parse({
      user_id: ID,
      name: 'Ana',
      phone: PHONE,
      initials: 'A',
      language: 'pt-BR',
      photo_url: 'https://storage.example.com/photos/ana.jpg?signature=abc',
      photo_status: 'available',
      roles: ['driver'],
    })
    expect(parsed.language).toBe('pt-BR')
    expect(parsed.photo_url).toBe('https://storage.example.com/photos/ana.jpg?signature=abc')
    expect(parsed.photo_status).toBe('available')
  })

  it('accepts a profile without a photo — both fields null', () => {
    const parsed = profileResult.parse({
      user_id: ID,
      name: 'Ana',
      phone: PHONE,
      initials: 'A',
      language: 'pt-BR',
      photo_url: null,
      photo_status: null,
      roles: [],
    })
    expect(parsed.photo_url).toBeNull()
    expect(parsed.photo_status).toBeNull()
  })

  it('rejects an unsupported language', () => {
    const bad = {
      user_id: ID,
      name: 'Ana',
      phone: PHONE,
      initials: 'A',
      language: 'fr',
      photo_url: null,
      photo_status: null,
      roles: [],
    }
    expect(profileResult.safeParse(bad).success).toBe(false)
  })
})

describe('myCompaniesResult', () => {
  it('carries the companies of the session, zero included', () => {
    expect(myCompaniesResult.parse({ companies: [] }).companies).toEqual([])
  })
})
