import { describe, expect, it } from 'vitest'
import { phone } from '../src/common/phone'

describe('phone', () => {
  it('accepts a Brazilian mobile', () => {
    expect(phone.parse({ country_code: '+55', number: '11987654321' })).toEqual({
      country_code: '+55',
      number: '11987654321',
    })
  })

  it('requires the leading + on the country code', () => {
    expect(phone.safeParse({ country_code: '55', number: '11987654321' }).success).toBe(false)
  })

  it('rejects a country code starting with 0', () => {
    expect(phone.safeParse({ country_code: '+055', number: '11987654321' }).success).toBe(false)
  })

  it('strips a leading zero (carrier prefix) from the number', () => {
    expect(phone.parse({ country_code: '+55', number: '011987654321' })).toEqual({
      country_code: '+55',
      number: '11987654321',
    })
  })

  it('rejects a number with non-digits', () => {
    expect(phone.safeParse({ country_code: '+55', number: '11 98765-4321' }).success).toBe(false)
  })

  it('rejects a number shorter than 8 significant digits', () => {
    expect(phone.safeParse({ country_code: '+55', number: '1234567' }).success).toBe(false)
  })

  it('rejects an empty number', () => {
    expect(phone.safeParse({ country_code: '+55', number: '' }).success).toBe(false)
  })

  it('rejects a number longer than E.164 allows', () => {
    expect(phone.safeParse({ country_code: '+55', number: '1'.repeat(16) }).success).toBe(false)
  })

  it('rejects country code + number exceeding 15 digits combined', () => {
    expect(phone.safeParse({ country_code: '+595', number: '123456789012345' }).success).toBe(false)
  })

  it('rejects extra keys', () => {
    const parsed = phone.safeParse({ country_code: '+55', number: '11987654321', label: 'home' })
    expect(parsed.success && 'label' in parsed.data).toBe(false)
  })
})
