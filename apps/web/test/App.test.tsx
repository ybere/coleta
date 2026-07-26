import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'

// App builds the real client from the config it is given, so stub the SDK constructor: the shell's index
// route (ProducersList) must never hit the network, and the auth gate must resolve to a signed-in session
// (one company) so the shell renders at all. Everything else about the provider tree stays real.
vi.mock('@coleta/sdk', () => ({
  createSdk: () => ({
    tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn() },
    auth: {
      myCompanies: vi.fn().mockResolvedValue({
        companies: [{ company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true }],
      }),
      issueAccessToken: vi.fn().mockResolvedValue({
        access_token: 'x',
        expires_in: 900,
        company_id: COMPANY,
        roles: ['admin'],
      }),
      endSession: vi.fn(),
    },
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
  localStorage.clear()
  queryClient.clear()
})

describe('App shell', () => {
  it('renders the nav section links', async () => {
    render(<App config={config} />)
    expect(await screen.findByRole('link', { name: 'Produtores' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Localidades' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Rotas' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Coletas' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pendências' })).toBeInTheDocument()
  })

  it('provides a QueryClient so useQueryClient does not throw', async () => {
    // Render App itself (no extra QueryClientProvider wrapper) to verify
    // that App's own <QueryClientProvider> is present and functional.
    // ProducersList (the default route) calls useQuery internally;
    // removing <QueryClientProvider> from App.tsx would throw an invariant
    // error during render, failing this test.
    render(<App config={config} />)
    expect(await screen.findByRole('navigation')).toBeInTheDocument()
  })
})
