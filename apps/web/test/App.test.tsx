import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// App builds the real client from the config it is given, so stub the SDK constructor: the shell's index
// route (ProducersList) must never hit the network. Everything else about the provider tree stays real.
vi.mock('@coleta/sdk', () => ({
  createSdk: () => ({
    catalog: {
      producers: vi.fn().mockResolvedValue({ items: [], next_cursor: null, active_total: 0 }),
    },
  }),
}))

import { App } from '../src/App'
import type { AppConfig } from '../src/config'
import { queryClient } from '../src/lib/queryClient'

const config: AppConfig = { api: { baseUrl: 'http://localhost:3000' } }

beforeEach(() => {
  queryClient.clear()
})

describe('App shell', () => {
  it('renders the nav with both section links', () => {
    render(<App config={config} />)
    expect(screen.getByRole('link', { name: 'Produtores' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Localidades' })).toBeInTheDocument()
  })

  it('provides a QueryClient so useQueryClient does not throw', () => {
    // Render App itself (no extra QueryClientProvider wrapper) to verify
    // that App's own <QueryClientProvider> is present and functional.
    // ProducersList (the default route) calls useQuery internally;
    // removing <QueryClientProvider> from App.tsx would throw an invariant
    // error during render, failing this test.
    render(<App config={config} />)
    expect(screen.getByRole('navigation')).toBeInTheDocument()
  })
})
