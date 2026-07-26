import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { RouteDetail } from './RouteDetail'

const get = vi.fn()
const changelog = vi.fn()
const sdk = { routes: { get, changelog } }
const ROUTE_ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'

function renderDetail() {
  return renderWithProviders(
    <Routes>
      <Route path="/routes/:id" element={<RouteDetail />} />
    </Routes>,
    { sdk, initialEntries: [`/routes/${ROUTE_ID}`] },
  )
}

beforeEach(() => {
  get.mockReset().mockResolvedValue({
    name: 'Rota Sul',
    weekday: 'tuesday',
    driver: { id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02', name: 'Antônio Silva' },
    localities: [
      { id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5aaa', name: 'Vale Verde', producers_count: 8 },
    ],
    quality: { active: true, tests: [{ type: 'temperature', enabled: true, evidence: 'photo' }] },
  })
  changelog.mockReset().mockResolvedValue({
    items: [
      { type: 'add', locality_name: 'Recanto do Vale', date: '2026-06-12T12:00:00.000Z' },
      { type: 'remove', locality_name: 'Serra Azul', date: '2026-06-01T12:00:00.000Z' },
      { type: 'init', date: '2026-05-20T12:00:00.000Z' },
    ],
  })
})

describe('RouteDetail', () => {
  it('renders the model cards and the human changelog sentences', async () => {
    renderDetail()
    expect(await screen.findByText('Rota Sul')).toBeInTheDocument()
    expect(screen.getByText('Terça')).toBeInTheDocument()
    expect(screen.getByText('Antônio Silva')).toBeInTheDocument()
    expect(screen.getByText('Vale Verde')).toBeInTheDocument()
    expect(screen.getByText('Recanto do Vale foi adicionada à rota')).toBeInTheDocument()
    expect(screen.getByText('Serra Azul foi removida da rota')).toBeInTheDocument()
    expect(screen.getByText('Rota criada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Editar rota' })).toBeInTheDocument()
  })

  /**
   * A failed read must not be an eternal "Carregando...". The route model is where the operator
   * checks which localities a run should have covered; a silent failure leaves them staring at a
   * spinner with nothing to retry.
   */
  it('says the route could not be loaded when the read fails, never loads forever', async () => {
    get.mockRejectedValue(new Error('network down'))
    renderDetail()
    expect(
      await screen.findByText('N\u00e3o foi poss\u00edvel carregar a rota.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Carregando...')).not.toBeInTheDocument()
  })

  it('shows the empty changelog state', async () => {
    changelog.mockResolvedValue({ items: [] })
    renderDetail()
    expect(await screen.findByText('Sem alterações registradas')).toBeInTheDocument()
  })
})
