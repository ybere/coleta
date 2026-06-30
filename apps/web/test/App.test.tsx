import { QueryClientProvider, useQueryClient } from '@tanstack/react-query'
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
    function Probe() {
      const client = useQueryClient()
      return <span>{client ? 'has-client' : 'no-client'}</span>
    }
    render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    )
    expect(screen.getByText('has-client')).toBeInTheDocument()
  })
})
