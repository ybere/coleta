// Design tokens derived from the "Campo & Leite" prototype (prototype/css/app.css).
// Color values are hex equivalents of the oklch custom properties defined in :root.
// Keys are in English; values mirror the prototype CSS exactly (converted from oklch).

export const tokens = {
  color: {
    // Neutrals (70–90% of pixels) — converted from oklch
    background: '#f7f7f1', // --bg:        oklch(97.5% 0.009 110) warm white
    surface: '#ffffff', // --surface:   oklch(100% 0 0)         card white
    surface2: '#f7faf2', // --surface-2: oklch(98% 0.01 120)     sunken card
    foreground: '#161f19', // --fg:        oklch(23% 0.018 155)    near-black
    muted: '#626c64', // --muted:     oklch(52% 0.018 152)    secondary text
    faint: '#8c958d', // --faint:     oklch(66% 0.015 150)    captions
    border: '#dee3db', // --border:    oklch(91% 0.012 135)    hairline
    border2: '#d0d7cd', // --border-2:  oklch(87% 0.015 135)

    // Brand / action — "verde-pasto" (pasture green)
    primary: '#0d6f45', // --brand:        oklch(48% 0.108 158) deep pasture green
    primaryPress: '#005d37', // --brand-press:  oklch(42% 0.10 158)
    primaryBright: '#2e9e52', // --brand-bright: oklch(62% 0.15 150)  vivid green
    primaryWash: '#e1f5e4', // --brand-wash:   oklch(95% 0.03 150)  soft selection bg
    primaryInk: '#004525', // --brand-ink:    oklch(34% 0.09 158)  text on wash

    // Milk golden — one warm moment per screen
    milk: '#e6be68', // --milk:      oklch(82% 0.115 85)
    milkDeep: '#99732b', // --milk-deep: oklch(58% 0.10 80)

    // Status
    success: '#348f4f', // --ok:           oklch(58% 0.13 150)
    successWash: '#dcf7e1', // --ok-wash:      oklch(95% 0.04 150)
    warning: '#da8a00', // --warn:         oklch(70% 0.155 70)
    warningWash: '#ffecc9', // --warn-wash:    oklch(95% 0.05 80)
    danger: '#d03739', // --danger:       oklch(57% 0.19 25)
    dangerWash: '#ffe5e1', // --danger-wash:  oklch(95% 0.04 25)
  },

  // Spacing scale — based on pixel values used across the prototype
  spacing: {
    '1': '4px',
    '2': '8px',
    '3': '12px',
    '4': '16px',
    '5': '20px',
    '6': '24px',
    '7': '28px',
    tap: '56px', // --tap: 56px — minimum touch target for non-technical users
  },

  // Font size scale — from prototype typography usage
  fontSize: {
    xs: '11.5px', // tab labels
    sm: '12.5px', // section labels, chips, field hints
    md: '15px', // list subtitles, settings rows
    base: '16px', // body, inputs (html font-size: 16px)
    lg: '17px', // button label
    xl: '18px', // row amounts, large buttons
    '2xl': '23px', // bottom-sheet titles
    '3xl': '26px', // screen h1 (appbar)
  },

  // Border radius scale — from --r-sm / --r / --r-lg / --r-pill
  radius: {
    sm: '12px', // --r-sm: 12px
    DEFAULT: '18px', // --r:    18px
    lg: '26px', // --r-lg: 26px
    pill: '999px', // --r-pill: 999px
  },
} as const

export type Tokens = typeof tokens
