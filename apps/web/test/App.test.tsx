import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Mock the sdk module so the shell's index route (ProducersList) never hits the network.
vi.mock('../src/lib/sdk', () => ({
  sdk: {
    catalog: {
      producers: vi.fn().mockResolvedValue({ items: [], next_cursor: null, active_total: 0 }),
    },
  },
}))

import { App } from '../src/App'
import { queryClient } from '../src/lib/queryClient'

beforeEach(() => {
  queryClient.clear()
})

describe('App shell', () => {
  it('renders the nav with both section links', () => {
    render(<App />)
    expect(screen.getByRole('link', { name: 'Produtores' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Localidades' })).toBeInTheDocument()
  })

  it('provides a QueryClient so useQueryClient does not throw', () => {
    // Render App itself (no extra QueryClientProvider wrapper) to verify
    // that App's own <QueryClientProvider> is present and functional.
    // ProducersList (the default route) calls useQuery internally;
    // removing <QueryClientProvider> from App.tsx would throw an invariant
    // error during render, failing this test.
    render(<App />)
    expect(screen.getByRole('navigation')).toBeInTheDocument()
  })
})
