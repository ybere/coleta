import type { tokens } from './tokens.js'

// The shadcn/ui + react-native-reusables semantic layer. Each role points at a PRIMITIVE color by name
// (a key of tokens.color) — never a new hex — so the single source of truth stays tokens.ts. Keys are
// camelCase here and emitted as kebab-case CSS variables (primaryForeground -> --primary-foreground).
type ColorKey = keyof typeof tokens.color
type Theme = Record<string, ColorKey>

// Light — the canonical mapping. D2: `muted` is a subtle BACKGROUND (surface2) and `mutedForeground`
// carries the old secondary-text color (#626c64), so `text-muted-foreground` renders exactly as before.
const light = {
  background: 'background',
  foreground: 'foreground',
  card: 'surface',
  cardForeground: 'foreground',
  popover: 'surface',
  popoverForeground: 'foreground',
  primary: 'primary',
  primaryForeground: 'surface',
  secondary: 'surface2',
  secondaryForeground: 'foreground',
  muted: 'surface2',
  mutedForeground: 'muted',
  accent: 'primaryWash',
  accentForeground: 'primaryInk',
  destructive: 'danger',
  destructiveForeground: 'surface',
  border: 'border',
  input: 'border',
  ring: 'primary',
} satisfies Theme

// Dark — starts minimal (D6): inverts background/foreground and derives surfaces/states from the
// primitives we already have. Where a dedicated dark primitive is missing it borrows the closest one;
// this is explicit visual debt to refine later, not a blocker for the foundation.
const dark = {
  background: 'foreground',
  foreground: 'background',
  card: 'foreground',
  cardForeground: 'background',
  popover: 'foreground',
  popoverForeground: 'background',
  primary: 'primaryBright',
  primaryForeground: 'surface',
  secondary: 'foreground',
  secondaryForeground: 'background',
  muted: 'foreground',
  mutedForeground: 'faint',
  accent: 'primaryInk',
  accentForeground: 'background',
  destructive: 'danger',
  destructiveForeground: 'surface',
  border: 'muted',
  input: 'muted',
  ring: 'primaryBright',
} satisfies Theme

export const semantic = { light, dark }
