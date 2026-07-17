import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { RouteDetail } from './RouteDetail'

const model = vi.fn()
const changelog = vi.fn()
const sdk = { routes: { model, changelog } }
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
  model.mockReset().mockResolvedValue({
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

  it('shows the empty changelog state', async () => {
    changelog.mockResolvedValue({ items: [] })
    renderDetail()
    expect(await screen.findByText('Sem alterações registradas')).toBeInTheDocument()
  })
})
