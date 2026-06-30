import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'

type RenderOptions = {
  initialEntries?: string[]
}

/** Render a UI tree wrapped in a fresh QueryClient and an in-memory router. */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  const { initialEntries = ['/'] } = options
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        initialEntries={initialEntries}
      >
        {ui}
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
