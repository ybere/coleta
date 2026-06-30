import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/modules/catalog/schema.ts',
  out: './migrations',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
})
