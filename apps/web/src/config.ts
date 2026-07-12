import { z } from 'zod'

/**
 * The ONE place the web app reads the environment. Only the top-level entry point (`main.tsx`) calls
 * loadConfig; everything else receives the values through the config/sdk context (see CLAUDE.md).
 *
 * Vite only exposes VITE_-prefixed vars to the browser bundle, so the server secrets that share the
 * repo-root .env can never reach here.
 */

// An empty variable in a .env is a mistake, not a value: treat "" as absent so the default applies.
const blankAsAbsent = (value: unknown) => (value === '' ? undefined : value)

const envSchema = z.object({
  VITE_API_URL: z.preprocess(blankAsAbsent, z.string().url().default('http://localhost:3000')),
})

export type AppConfig = {
  api: { baseUrl: string }
}

/** Throws on an invalid environment, naming every offending variable at once. */
export function loadConfig(env: Record<string, unknown> = import.meta.env): AppConfig {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    throw new Error(`Invalid environment:\n  ${problems.join('\n  ')}`)
  }
  return { api: { baseUrl: parsed.data.VITE_API_URL } }
}
