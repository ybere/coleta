import { describe, expect, it } from 'vitest'
import {
  companyEvidenceFolder,
  companyLogoFolder,
  companyMediaFolder,
  extensionFor,
  userPhotoFolder,
} from './keys'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a0001'
const USER = '01890a5d-ac96-774b-bcce-b302099a0002'

/**
 * The layout is the one thing every domain agrees on, so it is pinned here rather than asserted
 * piecemeal inside each slice's suite.
 */
describe('storage key layout', () => {
  it('hangs the profile photo off the USER, not off a tenant', () => {
    // Identity is cross-company: the photo follows the person into every company they belong to.
    expect(userPhotoFolder(USER)).toBe(`users/${USER}/photos`)
  })

  it('puts everything a tenant owns under ONE company prefix', () => {
    // This is the point of owner-first: offboarding/export is a single prefix, not a bucket scan.
    expect(companyLogoFolder(COMPANY)).toBe(`companies/${COMPANY}/logos`)
    expect(companyMediaFolder(COMPANY)).toBe(`companies/${COMPANY}/medias`)
    expect(companyEvidenceFolder(COMPANY, new Date('2026-07-24T12:00:00Z'))).toBe(
      `companies/${COMPANY}/evidences/2026/07`,
    )
    for (const folder of [
      companyLogoFolder(COMPANY),
      companyMediaFolder(COMPANY),
      companyEvidenceFolder(COMPANY, new Date('2026-07-24T12:00:00Z')),
    ]) {
      expect(folder.startsWith(`companies/${COMPANY}/`)).toBe(true)
    }
  })

  it('zero-pads the evidence month so periods sort lexicographically', () => {
    expect(companyEvidenceFolder(COMPANY, new Date('2026-01-05T00:00:00Z'))).toContain('/2026/01')
    expect(companyEvidenceFolder(COMPANY, new Date('2026-12-31T00:00:00Z'))).toContain('/2026/12')
  })

  it('partitions evidence by UTC, never by the server timezone', () => {
    // 23:30 on the 31st in UTC is already the next month in some local zones — the key must not move
    // because the server was redeployed elsewhere.
    expect(companyEvidenceFolder(COMPANY, new Date('2026-01-31T23:30:00Z'))).toContain('/2026/01')
  })

  describe('extensionFor', () => {
    it('maps every format the domains allow', () => {
      expect(extensionFor('image/jpeg')).toBe('jpg')
      expect(extensionFor('image/png')).toBe('png')
      expect(extensionFor('video/mp4')).toBe('mp4')
      expect(extensionFor('video/quicktime')).toBe('mov')
      expect(extensionFor('audio/mpeg')).toBe('mp3')
      expect(extensionFor('audio/mp4')).toBe('m4a')
    })

    it('throws on an unmapped type instead of guessing an extension', () => {
      // An unmapped type means a domain's allowlist drifted from the map — a bug to fix, not a 4xx.
      expect(() => extensionFor('application/pdf')).toThrow(/no file extension mapped/)
    })
  })
})
