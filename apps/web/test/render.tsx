import type { Sdk } from '@coleta/sdk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { SdkProvider } from '../src/providers/app'

type RenderOptions = {
  initialEntries?: string[]
  /**
   * The SDK the tree will see. It arrives by context, so a test supplies a fake client instead of mocking
   * the module, and only the methods it actually exercises need to exist.
   */
  sdk?: { catalog?: Partial<Sdk['catalog']> }
}

/** Render a UI tree wrapped in a fresh QueryClient, an in-memory router and an injected SDK. */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  const { initialEntries = ['/'], sdk = { catalog: {} } } = options
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <SdkProvider sdk={sdk as Sdk}>
      <QueryClientProvider client={client}>
        <MemoryRouter
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
          initialEntries={initialEntries}
        >
          {ui}
        </MemoryRouter>
      </QueryClientProvider>
    </SdkProvider>,
  )
}
