import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { semantic, tokens } from '../src'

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

// tokens.ts uses camelCase color keys; the Tailwind preset uses kebab-case so utilities read
// `text-primary-press` (not `text-primaryPress`). Digits are left attached (surface2 -> surface2).
const toPresetColorKey = (key: string): string => key.replace(/([A-Z])/g, '-$1').toLowerCase()

describe('tailwind preset', () => {
  const preset = require('../tailwind-preset.cjs')

  it('is a valid CJS preset shaped as theme.extend.{colors,spacing,fontSize,borderRadius}', () => {
    const extend = preset.theme.extend
    expect(extend.colors).toBeTypeOf('object')
    expect(extend.spacing).toBeTypeOf('object')
    expect(extend.fontSize).toBeTypeOf('object')
    expect(extend.borderRadius).toBeTypeOf('object')
  })

  // Colors now flow through CSS variables (hsl(var(--x))) so shadcn/RNR themes and dark mode work off
  // the same source. Guard the FULL bridge: every primitive AND every shadcn semantic role must be a
  // `hsl(var(--<kebab>))` reference, so a silent edit to either side fails instead of drifting.
  it('maps every primitive token color to hsl(var(--x))', () => {
    for (const key of Object.keys(tokens.color)) {
      const kebab = toPresetColorKey(key)
      expect(preset.theme.extend.colors[kebab]).toBe(`hsl(var(--${kebab}))`)
    }
  })

  it('adds the shadcn semantic color keys as hsl(var(--x))', () => {
    for (const key of Object.keys(semantic.light)) {
      const kebab = toPresetColorKey(key)
      expect(preset.theme.extend.colors[kebab]).toBe(`hsl(var(--${kebab}))`)
    }
  })

  it('mirrors spacing, fontSize and radius scales 1:1', () => {
    for (const [key, value] of Object.entries(tokens.spacing)) {
      expect(preset.theme.extend.spacing[key]).toBe(value)
    }
    for (const [key, value] of Object.entries(tokens.fontSize)) {
      expect(preset.theme.extend.fontSize[key]).toBe(value)
    }
    // tokens.radius maps onto Tailwind's borderRadius slot.
    for (const [key, value] of Object.entries(tokens.radius)) {
      expect(preset.theme.extend.borderRadius[key]).toBe(value)
    }
  })
})
