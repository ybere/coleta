// Dynamic Expo config. Its only job beyond app.json is to load the monorepo-root .env so a single .env
// feeds the API, web and mobile. Only EXPO_PUBLIC_*-prefixed vars from it reach the app bundle (Expo's
// rule) — POSTGRES_PASSWORD and other server secrets in that file stay out of the shipped JS. The static
// app.json is passed in as `config` and returned unchanged.
const path = require('node:path')

try {
  // Node >= 20.12 / 22 built-in. Runs during `expo start` config resolution, before Metro bundles, so any
  // EXPO_PUBLIC_* value is inlined into the bundle.
  process.loadEnvFile(path.resolve(__dirname, '../../.env'))
} catch (error) {
  // A missing root .env is fine — CI and production inject the environment directly. Anything else (an
  // unreadable or malformed file) must surface rather than boot the app with silently absent config.
  if (error.code !== 'ENOENT') throw error
}

module.exports = ({ config }) => config
