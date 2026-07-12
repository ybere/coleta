import { z } from 'zod'

/**
 * The ONE place the mobile app reads the environment. Only the top-level entry point (`app/_layout.tsx`)
 * calls loadConfig; everything else receives the values through the config/sdk context (see CLAUDE.md).
 *
 * Metro inlines `process.env.EXPO_PUBLIC_*` by literal match at build time — a dynamic lookup such as
 * env[name] would compile to undefined. Hence the literal reference in `expoEnv()`, which is also the
 * seam that lets tests pass an environment in.
 */

// An empty variable in a .env is a mistake, not a value: treat "" as absent so the default applies.
const blankAsAbsent = (value: unknown) => (value === '' ? undefined : value)

const envSchema = z.object({
  EXPO_PUBLIC_API_URL: z.preprocess(
    blankAsAbsent,
    z.string().url().default('http://localhost:3000'),
  ),
})

export type AppConfig = {
  api: { baseUrl: string }
}

/** Only EXPO_PUBLIC_-prefixed vars reach the bundle, so no server secret from the root .env can land here. */
function expoEnv(): Record<string, unknown> {
  return { EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL }
}

/** Throws on an invalid environment, naming every offending variable at once. */
export function loadConfig(env: Record<string, unknown> = expoEnv()): AppConfig {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    throw new Error(`Invalid environment:\n  ${problems.join('\n  ')}`)
  }
  return { api: { baseUrl: parsed.data.EXPO_PUBLIC_API_URL } }
}
