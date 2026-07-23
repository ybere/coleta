import { describe, expect, it } from 'vitest'
import { buildThemeCss, hexToHslTriple, semantic, tokens } from '../src'

describe('semantic map', () => {
  it('exposes light and dark themes that reference primitive color keys by name', () => {
    for (const theme of [semantic.light, semantic.dark]) {
      for (const ref of Object.values(theme)) {
        expect(tokens.color).toHaveProperty(ref)
      }
    }
  })

  it('keeps the shadcn color/foreground pairs the components rely on', () => {
    for (const key of [
      'background',
      'foreground',
      'primary',
      'primaryForeground',
      'muted',
      'mutedForeground',
      'border',
      'ring',
      'destructive',
    ]) {
      expect(semantic.light).toHaveProperty(key)
      expect(semantic.dark).toHaveProperty(key)
    }
  })
})

describe('buildThemeCss', () => {
  const css = buildThemeCss()

  it('emits :root and .dark blocks', () => {
    expect(css).toMatch(/:root\s*{/)
    expect(css).toMatch(/\.dark\s*{/)
  })

  it('derives semantic variables in HSL from the referenced primitives (light)', () => {
    expect(css).toContain(`--primary: ${hexToHslTriple(tokens.color.primary)};`)
    // D2: muted is now a background (surface2); its foreground carries the old text color (#626c64).
    expect(css).toContain(`--muted: ${hexToHslTriple(tokens.color.surface2)};`)
    expect(css).toContain(`--muted-foreground: ${hexToHslTriple(tokens.color.muted)};`)
    // primary-foreground: text on the deep green is the card white (surface).
    expect(css).toContain(`--primary-foreground: ${hexToHslTriple(tokens.color.surface)};`)
  })

  it('emits --radius as a fixed px value (no shadcn calc() chain)', () => {
    expect(css).toContain(`--radius: ${tokens.radius.DEFAULT};`)
  })

  it('also emits the project primitives so bg-surface/bg-milk/text-faint keep working', () => {
    expect(css).toContain(`--surface: ${hexToHslTriple(tokens.color.surface)};`)
    expect(css).toContain(`--milk: ${hexToHslTriple(tokens.color.milk)};`)
    expect(css).toContain(`--primary-wash: ${hexToHslTriple(tokens.color.primaryWash)};`)
    expect(css).toContain(`--faint: ${hexToHslTriple(tokens.color.faint)};`)
  })
})
