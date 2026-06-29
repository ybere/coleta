import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { tokens } from '../src'

const require = createRequire(import.meta.url)

describe('tokens', () => {
  it('exposes a brand primary color as a hex/rgb string', () => {
    expect(typeof tokens.color.primary).toBe('string')
    expect(tokens.color.primary).toMatch(/^#|rgb/)
  })
  it('has non-empty spacing, fontSize and radius scales', () => {
    expect(Object.keys(tokens.spacing).length).toBeGreaterThan(0)
    expect(Object.keys(tokens.fontSize).length).toBeGreaterThan(0)
    expect(Object.keys(tokens.radius).length).toBeGreaterThan(0)
  })
})

describe('tailwind preset', () => {
  it('mirrors token colors into theme.extend.colors', () => {
    const preset = require('../tailwind-preset.cjs')
    expect(preset.theme.extend.colors.primary).toBe(tokens.color.primary)
  })
})
