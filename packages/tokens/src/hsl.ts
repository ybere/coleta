// Converts a hex color into the bare `<H S% L%>` triple that shadcn/ui and react-native-reusables
// consume as `hsl(var(--x))`. Hex stays the single source of truth in tokens.ts; HSL is derived here,
// never authored by hand.

const parseHex = (hex: string): [number, number, number] => {
  const clean = hex.replace(/^#/, '')
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return [r / 255, g / 255, b / 255]
}

export const hexToHslTriple = (hex: string): string => {
  const [r, g, b] = parseHex(hex)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2

  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) {
      h = (g - b) / d + (g < b ? 6 : 0)
    } else if (max === g) {
      h = (b - r) / d + 2
    } else {
      h = (r - g) / d + 4
    }
    h /= 6
  }

  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`
}
