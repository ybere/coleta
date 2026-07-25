---
version: alpha
name: Campo & Leite
description: >-
  Visual identity for coleta — a multi-tenant milk-collection system for
  dairies. Warm, calm, high-legibility UI for non-technical field users.
  Values mirror the @coleta/tokens package (packages/tokens), themselves
  derived from the "Campo & Leite" prototype (prototype/css/app.css).
colors:
  # Neutrals (70-90% of pixels)
  background: "#f7f7f1"
  surface: "#ffffff"
  surface2: "#f7faf2"
  foreground: "#161f19"
  muted: "#626c64"
  faint: "#8c958d"
  border: "#dee3db"
  border2: "#d0d7cd"
  # Brand / action — "verde-pasto" (pasture green)
  primary: "#0d6f45"
  primaryPress: "#005d37"
  primaryBright: "#2e9e52"
  primaryWash: "#e1f5e4"
  primaryInk: "#004525"
  # Milk golden — one warm moment per screen
  milk: "#e6be68"
  milkDeep: "#99732b"
  # Status
  success: "#348f4f"
  successWash: "#dcf7e1"
  warning: "#da8a00"
  warningWash: "#ffecc9"
  danger: "#d03739"
  dangerWash: "#ffe5e1"
typography:
  headline-lg:
    fontFamily: Bricolage Grotesque
    fontSize: 26px
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Bricolage Grotesque
    fontSize: 23px
    fontWeight: 700
    lineHeight: 1.14
    letterSpacing: -0.02em
  title-amount:
    fontFamily: Bricolage Grotesque
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.02em
  body-lg:
    fontFamily: Inter
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.3
  body-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.45
  label-sm:
    fontFamily: Inter
    fontSize: 12.5px
    fontWeight: 600
    lineHeight: 1.2
  label-xs:
    fontFamily: Inter
    fontSize: 11.5px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0.02em
rounded:
  sm: 12px
  md: 18px
  lg: 26px
  full: 999px
spacing:
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "7": 28px
  tap: 56px
components:
  # Surfaces (background + foreground pairs)
  surface-page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
  surface-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: 16px
  surface-sunken:
    backgroundColor: "{colors.surface2}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.sm}"
  text-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    typography: "{typography.body-sm}"
  # Primary action
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.body-lg}"
    rounded: "{rounded.full}"
    padding: 16px
    height: 56px
  button-primary-pressed:
    backgroundColor: "{colors.primaryPress}"
    textColor: "{colors.surface}"
  focus-ring:
    backgroundColor: "{colors.primaryBright}"
  chip-selected:
    backgroundColor: "{colors.primaryWash}"
    textColor: "{colors.primaryInk}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
  # Accent
  badge-milk:
    backgroundColor: "{colors.milk}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
  bar-milk-deep:
    backgroundColor: "{colors.milkDeep}"
  # Status badges (wash background + dark ink) and their solid dots
  badge-success:
    backgroundColor: "{colors.successWash}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
  dot-success:
    backgroundColor: "{colors.success}"
  badge-warning:
    backgroundColor: "{colors.warningWash}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
  dot-warning:
    backgroundColor: "{colors.warning}"
  badge-danger:
    backgroundColor: "{colors.dangerWash}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
  dot-danger:
    backgroundColor: "{colors.danger}"
  # Hairlines and loading state (non-text fills)
  divider:
    backgroundColor: "{colors.border}"
  divider-strong:
    backgroundColor: "{colors.border2}"
  skeleton:
    backgroundColor: "{colors.faint}"
---

# Campo & Leite

## Overview

Campo & Leite is the visual identity of **coleta**, an admin and field tool
used by dairy cooperatives to register producers and the localities they
deliver milk from. The audience is non-technical: route drivers, collection
agents, and cooperative staff, frequently outdoors and in a hurry.

The UI should feel **calm, warm, and trustworthy** — closer to a well-kept
field notebook than to a dense enterprise dashboard. Neutrals carry 70-90% of
every screen; a single deep **pasture green** drives action, and a warm
**milk gold** appears at most once per screen as a moment of emphasis.
Generous spacing, large touch targets (minimum 56px), and high legibility take
priority over information density. Nothing decorative competes with the one
action the user came to perform.

## Colors

The palette is rooted in warm, low-chroma neutrals with one green action color
and a single golden accent. Status colors are reserved for feedback only.

- **Primary (#0d6f45) — Verde-Pasto:** A deep pasture green, the sole driver
  for primary actions, selection, and active state. Use it sparingly.
- **Foreground (#161f19):** A near-black ink with a green undertone for all
  body copy and headlines.
- **Muted (#626c64):** Secondary text — subtitles, metadata, helper text.
- **Faint (#8c958d):** Captions and disabled or loading placeholders only;
  never primary reading text.
- **Background (#f7f7f1) / Surface (#ffffff):** A warm off-white page with
  pure-white cards layered on top, softer than a clinical pure-white screen.
- **Milk (#e6be68):** A warm golden accent for one highlighted moment per
  screen (a featured total, a celebratory badge). Never an action color.
- **Success / Warning / Danger:** Feedback only. Solid tones (#348f4f,
  #da8a00, #d03739) drive small status dots; their soft washes back text
  badges, which are written in foreground ink for guaranteed legibility.

## Typography

Two families carry the system. **Bricolage Grotesque** gives headlines and
numeric totals an institutional, confident voice; **Inter** handles all body
copy, controls, and labels for sustained on-screen readability.

- **Headlines (`headline-lg`, `headline-md`):** Bricolage Grotesque 700 with
  tight -0.02em tracking — screen titles and bottom-sheet headers.
- **Amounts (`title-amount`):** Bricolage Grotesque 700 for liters and counts,
  where a numeric figure deserves emphasis in a list row.
- **Body (`body-lg`, `body-md`, `body-sm`):** Inter — `body-lg` (17px,
  semibold) is the button label; `body-md` (16px) is the reading and input
  default; `body-sm` (15px) is for list subtitles and settings rows.
- **Labels (`label-sm`, `label-xs`):** Inter semibold for section labels,
  chips, and tab labels. `label-xs` carries slight +0.02em tracking.

## Layout

A single-column, content-first layout on mobile, widening to a comfortable
fixed max width on the admin web. Rhythm comes from a **4px-based spacing
scale** (`1`=4px through `7`=28px), keeping vertical spacing consistent.

The `tap` token (56px) is the **minimum interactive height** for buttons and
list rows — a deliberate floor so non-technical users in the field can act
without precision. Related items are grouped into white cards with generous
internal padding (16px); unrelated groups are separated by whitespace before
any divider.

## Elevation & Depth

Depth is conveyed through **tonal layering**, not heavy shadows. The warm
off-white `background` recedes; pure-white `surface` cards sit above it, with
`surface2` for sunken or secondary panels. Where a boundary is still needed,
a hairline `divider` (or `divider-strong`) does the work. Shadows, when used at
all, stay soft and low — the hierarchy reads from tone and spacing first.

## Shapes

Corners are **soft and friendly**. Cards use the default 18px radius (`md`),
inputs and small surfaces use 12px (`sm`), and prominent containers use 26px
(`lg`). Buttons, chips, and badges are fully rounded pills (`full`, 999px).
The system stays consistent: a view does not mix pill and sharp shapes.

## Components

Components compose the tokens above; variants share a base key with a state
suffix (e.g. `button-primary` / `button-primary-pressed`).

- **Buttons:** `button-primary` is green-on-white at full pill radius and the
  56px tap height; `button-primary-pressed` darkens to `primaryPress`.
- **Chips:** `chip-selected` pairs the `primaryWash` background with
  `primaryInk` text for a soft, high-contrast active state.
- **Badges & dots:** Status `badge-*` use a soft wash behind foreground ink;
  `dot-*` use the solid status tone for compact indicators. `badge-milk` is
  the single golden accent.
- **Surfaces:** `surface-page`, `surface-card`, and `surface-sunken` define the
  tonal layers; `divider` / `divider-strong` are the hairlines.
- **Loading:** `skeleton` uses `faint` as a neutral placeholder fill.

## Component library

Primitives are not hand-rolled. The web uses **shadcn/ui** and the mobile app
uses **react-native-reusables** — the same component vocabulary (`Button`,
`Input`, `Card`, …) and variant names across both platforms, vendored into
`src/components/ui` (web) and `components/ui` (mobile) so the code is ours to
tune. Both read their colors from **CSS variables in HSL**, derived from
`@coleta/tokens` (the hex is still the single source of truth) and materialised
into each app's entry stylesheet by `pnpm --filter @coleta/tokens gen:css`. This
is what lets a shadcn/RNR component drop in without re-theming, and it turns on
**dark mode** (`darkMode: class`) from the same source.

One naming note carried over from the shadcn convention: `muted` is a subtle
**background**, and the old secondary-text color (#626c64) now lives on
`muted-foreground` — use `text-muted-foreground` for subtitles and metadata.
Add a component with `pnpm dlx shadcn@latest add <name>` (web); the mobile
counterpart is authored to match. See
[ADR-0009](docs/adr/0009-shadcn-rnr-e-tokens-css-vars-hsl.md).

## Do's and Don'ts

- **Do** reserve the primary green for the single most important action per
  screen; everything else is neutral.
- **Do** keep every interactive row at least 56px tall (`tap`).
- **Do** write status badges in foreground ink over a soft wash to keep
  WCAG AA contrast (4.5:1 for normal text).
- **Don't** use `milk` or any status color as an action color.
- **Don't** use `faint` for primary reading text — captions and placeholders
  only.
- **Don't** mix pill and sharp corners in the same view, or lean on heavy
  shadows where a tonal layer or hairline will do.
