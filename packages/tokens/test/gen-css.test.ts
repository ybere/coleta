import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildThemeCss } from '../src'

// Anti-drift guard for the materialised CSS: if tokens.ts or semantic.ts change without re-running
// `pnpm --filter @coleta/tokens gen:css`, the committed app stylesheets fall out of sync and this fails.
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
const read = (rel: string): string => readFileSync(`${repoRoot}${rel}`, 'utf8')

describe('generated app theme CSS', () => {
  it('web index.css embeds the current buildThemeCss() output (.dark selector)', () => {
    expect(read('apps/web/src/index.css')).toContain(buildThemeCss())
  })

  it('mobile global.css embeds the current buildThemeCss() output (.dark:root selector)', () => {
    expect(read('apps/mobile/global.css')).toContain(buildThemeCss({ darkSelector: '.dark:root' }))
  })
})
