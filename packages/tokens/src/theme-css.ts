import { hexToHslTriple } from './hsl.js'
import { semantic } from './semantic.js'
import { tokens } from './tokens.js'

// Generates the `:root {…} .dark {…}` block that both apps embed (web: src/index.css, mobile:
// global.css). The anti-drift test guards that this output stays in sync with tokens.ts + semantic.ts.

type ColorKey = keyof typeof tokens.color

// camelCase -> kebab-case, matching the preset's convention (primaryPress -> primary-press).
const toKebab = (key: string): string => key.replace(/([A-Z])/g, '-$1').toLowerCase()

const rootVars = (): Map<string, string> => {
  const vars = new Map<string, string>()
  // Primitives first: every raw token color becomes a variable so bg-surface/text-faint/bg-milk resolve.
  for (const [key, hex] of Object.entries(tokens.color)) {
    vars.set(toKebab(key), hexToHslTriple(hex))
  }
  // Semantic layer overlays the shadcn names; a colliding name (muted) takes the semantic value.
  for (const [key, ref] of Object.entries(semantic.light) as [string, ColorKey][]) {
    vars.set(toKebab(key), hexToHslTriple(tokens.color[ref]))
  }
  return vars
}

const darkVars = (): Map<string, string> => {
  // Dark only re-declares the semantic roles that flip; raw primitives are theme-independent.
  const vars = new Map<string, string>()
  for (const [key, ref] of Object.entries(semantic.dark) as [string, ColorKey][]) {
    vars.set(toKebab(key), hexToHslTriple(tokens.color[ref]))
  }
  return vars
}

const renderBlock = (selector: string, vars: Map<string, string>, extra: string[] = []): string => {
  const lines = [...[...vars].map(([name, value]) => `  --${name}: ${value};`), ...extra]
  return `${selector} {\n${lines.join('\n')}\n}`
}

// The dark block's selector differs by platform: web (Tailwind darkMode:['class']) toggles `.dark`
// on <html>, while NativeWind v4's class-based dark matches `.dark:root`. One source, two selectors.
export type ThemeCssOptions = { darkSelector?: string }

export const buildThemeCss = ({ darkSelector = '.dark' }: ThemeCssOptions = {}): string => {
  // D2/radius: emit --radius as a fixed px value, no shadcn calc() chain (keeps our px radius scale).
  const root = renderBlock(':root', rootVars(), [`  --radius: ${tokens.radius.DEFAULT};`])
  const dark = renderBlock(darkSelector, darkVars())
  return `${root}\n\n${dark}\n`
}

export { semantic }
