import { createSdk } from '@coleta/sdk'

const baseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

export const sdk = createSdk({ baseUrl })
