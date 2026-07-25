import { describe, expect, it } from 'vitest'
import { hexToHslTriple } from '../src'

// The triple is the bare `<H S% L%>` that shadcn consumes as `hsl(var(--x))` — no `hsl()` wrapper.
describe('hexToHslTriple', () => {
  it('maps achromatic anchors (hand-computed)', () => {
    expect(hexToHslTriple('#ffffff')).toBe('0 0% 100%')
    expect(hexToHslTriple('#000000')).toBe('0 0% 0%')
    expect(hexToHslTriple('#808080')).toBe('0 0% 50%')
  })

  it('maps a pure primary hue (hand-computed)', () => {
    expect(hexToHslTriple('#ff0000')).toBe('0 100% 50%')
    expect(hexToHslTriple('#00ff00')).toBe('120 100% 50%')
    expect(hexToHslTriple('#0000ff')).toBe('240 100% 50%')
  })

  it('accepts hex without the leading hash and is case-insensitive', () => {
    expect(hexToHslTriple('FFFFFF')).toBe('0 0% 100%')
    expect(hexToHslTriple('#FF0000')).toBe('0 100% 50%')
  })

  it('maps the brand green to a stable green-hued triple', () => {
    // #0d6f45 — deep pasture green: hue in the green band, mid saturation, dark.
    const triple = hexToHslTriple('#0d6f45')
    const [h, s, l] = triple.split(' ')
    expect(Number(h)).toBeGreaterThan(120)
    expect(Number(h)).toBeLessThan(160)
    expect(s).toMatch(/%$/)
    expect(l).toMatch(/%$/)
  })
})
