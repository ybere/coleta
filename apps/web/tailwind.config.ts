import type { Config } from 'tailwindcss'

const config: Config = {
  presets: [require('@coleta/tokens/tailwind-preset')],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
}

export default config
