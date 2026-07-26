import { render, screen } from '@testing-library/react'
import { matchRoutes } from 'react-router-dom'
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
import { appRoutes } from '../src/router'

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

  /**
   * The links were proven only by EXISTENCE: a typo in any `to` renders a perfectly good <a> that
   * navigates nowhere, and both this file and router.test.tsx stay green — router.test.tsx mounts the
   * route table directly and never reads the shell. That is the same reachability hole Task 13 closed
   * one level down, and the section it guards (Coletas, Pendências) is the slice's whole surface.
   */
  it('every shell link points at a path the route table actually serves', async () => {
    render(<App config={config} />)
    await screen.findByRole('navigation')
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '')
    expect(hrefs).toContain('/collection')
    expect(hrefs).toContain('/pendencias/conflitos')
    for (const href of hrefs) {
      expect(matchRoutes(appRoutes, href), `no route serves ${href}`).not.toBeNull()
    }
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
