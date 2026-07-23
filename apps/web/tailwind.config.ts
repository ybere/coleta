import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: ['class'],
  presets: [require('@coleta/tokens/tailwind-preset')],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  plugins: [require('tailwindcss-animate')],
}

export default config
