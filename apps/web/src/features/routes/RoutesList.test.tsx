import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { RoutesList } from './RoutesList'

const list = vi.fn()
const editor = vi.fn()
const sdk = { routes: { list, editor } }

const ROUTE_ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const DRIVER_ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'

const summary = {
  route_id: ROUTE_ID,
  name: 'Rota Sul',
  weekday: 'tuesday' as const,
  driver: { id: DRIVER_ID, name: 'Antônio Silva' },
  localities_count: 5,
  producers_count: 14,
  quality_active: true,
}

beforeEach(() => {
  list.mockReset().mockResolvedValue({ items: [summary], active_total: 1 })
  editor.mockReset().mockResolvedValue({
    weekday_options: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
    available_drivers: [{ id: DRIVER_ID, name: 'Antônio Silva' }],
    localities: [],
  })
})

describe('RoutesList', () => {
  it('renders the route row with weekday, driver, counts and the quality badge', async () => {
    renderWithProviders(<RoutesList />, { sdk })
    // Scope to the route row: 'Terça' and 'Antônio Silva' also appear as filter <option> labels.
    const row = (await screen.findByText('Rota Sul')).closest('button') as HTMLElement
    expect(within(row).getByText('Rota Sul')).toBeInTheDocument()
    expect(within(row).getByText('Terça')).toBeInTheDocument()
    expect(within(row).getByText('Antônio Silva')).toBeInTheDocument()
    expect(within(row).getByText('5 localidades · 14 produtores')).toBeInTheDocument()
    expect(within(row).getByText('Qualidade')).toBeInTheDocument()
    expect(screen.getByText('1 rotas ativas')).toBeInTheDocument()
  })

  it('shows the empty state when there are no routes', async () => {
    list.mockResolvedValue({ items: [], active_total: 0 })
    renderWithProviders(<RoutesList />, { sdk })
    expect(await screen.findByText('Nenhuma rota encontrada')).toBeInTheDocument()
  })

  /**
   * A failed read is NOT an empty catalogue. "Nenhuma rota encontrada" tells the operator the dairy
   * has no routes, and they act on it — they go create one, or they stop looking for the run that
   * should be there. The four collection screens closed this hole; this list has the same one.
   */
  it('reads as a failure when the list cannot load, never as an empty catalogue', async () => {
    list.mockRejectedValue(new Error('network down'))
    renderWithProviders(<RoutesList />, { sdk })
    expect(
      await screen.findByText('N\u00e3o foi poss\u00edvel carregar as rotas.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma rota encontrada')).not.toBeInTheDocument()
    expect(screen.queryByText('Carregando...')).not.toBeInTheDocument()
  })

  it('refetches with the weekday filter when one is picked', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RoutesList />, { sdk })
    await screen.findByText('Rota Sul')
    await user.selectOptions(screen.getByLabelText('Dia da semana'), 'tuesday')
    await waitFor(() => {
      expect(list).toHaveBeenLastCalledWith({ weekday: 'tuesday' })
    })
  })
})
