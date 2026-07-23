// Writes the theme CSS (buildThemeCss output) into both apps' entry stylesheets. The color variables
// are DERIVED from tokens.ts, so this is the one place that materialises them for Vite (web) and
// NativeWind (mobile). Run `pnpm --filter @coleta/tokens gen:css` after changing tokens or semantic.ts;
// the per-app guard tests fail if the committed CSS drifts from this output.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildThemeCss } from '../src/theme-css.js'

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

// Web: Tailwind darkMode:['class'] toggles `.dark` on <html>.
const webCss = `${buildThemeCss()}\n@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`
writeFileSync(`${repoRoot}apps/web/src/index.css`, webCss)

// Mobile: NativeWind v4 class-based dark matches `.dark:root`; the @tailwind at-rules need biome-ignore.
const mobileCss = `/* NativeWind v4 input file. The @tailwind directives are processed by the Tailwind
   compiler via Metro/withNativeWind; biome does not understand them. */
/* Theme variables below are GENERATED from @coleta/tokens — run \`pnpm --filter @coleta/tokens gen:css\`.
   Guarded by apps/mobile/__tests__/theme-css.test.ts. */
${buildThemeCss({ darkSelector: '.dark:root' })}
/* biome-ignore lint/suspicious/noUnknownAtRules: tailwind directive */
@tailwind base;
/* biome-ignore lint/suspicious/noUnknownAtRules: tailwind directive */
@tailwind components;
/* biome-ignore lint/suspicious/noUnknownAtRules: tailwind directive */
@tailwind utilities;
`
writeFileSync(`${repoRoot}apps/mobile/global.css`, mobileCss)

console.log('Generated theme CSS for web + mobile from @coleta/tokens')
