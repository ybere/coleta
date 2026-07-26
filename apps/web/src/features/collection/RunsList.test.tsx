import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { RunsList } from './RunsList'

const runs = vi.fn()
const sdk = { collection: { runs } }

const item = {
  run_id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01',
  collection_date: '2026-07-24',
  status: 'finalized' as const,
  reopened: false,
  delivery: 'pending' as const,
  route: { id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02', name: 'Rota Sul' },
  driver: { id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03', name: 'Antônio Silva' },
  total_liters: 996,
  recorded_count: 9,
  producers_total: 14,
}

beforeEach(() => {
  runs.mockReset().mockResolvedValue({ items: [item], next_cursor: null })
})

describe('RunsList', () => {
  it('lists the day with the route, the driver, the total and the counters', async () => {
    renderWithProviders(<RunsList />, { sdk })
    const row = await screen.findByRole('listitem')
    expect(within(row).getByText('Rota Sul')).toBeInTheDocument()
    expect(within(row).getByText('Antônio Silva')).toBeInTheDocument()
    expect(within(row).getByText('996 L')).toBeInTheDocument()
    expect(within(row).getByText('9 de 14 produtores')).toBeInTheDocument()
    expect(within(row).getByText('Finalizada')).toBeInTheDocument()
    expect(within(row).getByText('Entrega pendente')).toBeInTheDocument()
  })

  it('says "reaberta" instead of the raw status once the admin reopened it (#21)', async () => {
    runs.mockResolvedValue({
      items: [{ ...item, status: 'in_progress', reopened: true }],
      next_cursor: null,
    })
    renderWithProviders(<RunsList />, { sdk })
    expect(await screen.findByText('Reaberta')).toBeInTheDocument()
  })

  it('asks for today by default and refetches when the day changes', async () => {
    renderWithProviders(<RunsList />, { sdk })
    await screen.findByRole('listitem')
    // The dairy's day, in LOCAL time — near midnight a UTC day would name yesterday. `sv-SE` is the
    // locale whose short date already IS YYYY-MM-DD, so this recomputes the expectation independently.
    const localToday = new Date().toLocaleDateString('sv-SE')
    expect(runs).toHaveBeenCalledWith(expect.objectContaining({ date: localToday }))

    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2026-07-01' } })
    await waitFor(() => {
      expect(runs).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2026-07-01' }))
    })
  })

  it('shows an empty state instead of a bare list', async () => {
    runs.mockResolvedValue({ items: [], next_cursor: null })
    renderWithProviders(<RunsList />, { sdk })
    expect(await screen.findByText('Nenhuma coleta neste dia.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  /**
   * A failed read must never read as "nobody collected today": the admin acts on that — calls the
   * driver, disputes the delivery — and the day's collections are in fact sitting on the server.
   */
  it('says the day could not be loaded when the read fails, never that it was empty', async () => {
    runs.mockRejectedValue(new Error('network down'))
    renderWithProviders(<RunsList />, { sdk })
    expect(
      await screen.findByText('Não foi possível carregar as coletas deste dia.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma coleta neste dia.')).not.toBeInTheDocument()
  })
})
