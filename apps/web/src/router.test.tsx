import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRoutes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/render'
import { appRoutes } from './router'

const RUN = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a99'

/** The app's own route table, mounted exactly as Shell mounts it. */
function Routed() {
  return useRoutes(appRoutes)
}

const sdk = () => ({
  collection: {
    runs: vi.fn().mockResolvedValue({ items: [], next_cursor: null, day_total_liters: 0 }),
    run: vi.fn().mockRejectedValue(new Error('offline')),
    conflicts: vi.fn().mockResolvedValue({ items: [], next_cursor: null, pending_total: 0 }),
    looseEntries: vi
      .fn()
      .mockResolvedValue({ items: [], next_cursor: null, pending_total: 0, pending_liters: 0 }),
  },
})

/**
 * These tests pin the deliverable of the collection slice's wiring: every screen stays REACHABLE.
 * A renamed `path` (or a drifted `<Link to>`) silently kills a screen — exactly the state the
 * slice shipped its first three screens in. Each case asserts the screen's own copy, so it fails
 * loudly the day the table and the screens disagree. No SDK call counts are asserted.
 */
describe('collection routes', () => {
  it('/collection reaches RunsList', async () => {
    renderWithProviders(<Routed />, { sdk: sdk(), initialEntries: ['/collection'] })
    expect(await screen.findByRole('heading', { name: 'Coletas' })).toBeInTheDocument()
    expect(await screen.findByText('Nenhuma coleta neste dia.')).toBeInTheDocument()
  })

  it('/collection/runs/:id reaches RunDetail', async () => {
    renderWithProviders(<Routed />, { sdk: sdk(), initialEntries: [`/collection/runs/${RUN}`] })
    expect(await screen.findByText('Não foi possível carregar a coleta.')).toBeInTheDocument()
  })

  it('/pendencias/conflitos reaches ConflictsQueue', async () => {
    renderWithProviders(<Routed />, { sdk: sdk(), initialEntries: ['/pendencias/conflitos'] })
    expect(await screen.findByText('Sem conflitos em aberto. Tudo conciliado.')).toBeInTheDocument()
  })

  it('/pendencias/avulsas reaches LooseEntriesQueue', async () => {
    renderWithProviders(<Routed />, { sdk: sdk(), initialEntries: ['/pendencias/avulsas'] })
    expect(
      await screen.findByText('Nenhuma coleta avulsa aguardando. Tudo vinculado.'),
    ).toBeInTheDocument()
  })

  it('/pendencias alone lands on the conflicts queue', async () => {
    renderWithProviders(<Routed />, { sdk: sdk(), initialEntries: ['/pendencias'] })
    expect(await screen.findByText('Sem conflitos em aberto. Tudo conciliado.')).toBeInTheDocument()
  })
})

/**
 * The two queues are sibling pending-work lists, so they live as tabs under Pendências: the loose
 * queue must be one CLICK away, never a typed URL — an unreachable queue is milk without
 * attribution, and therefore without payment, that no operator can see.
 */
describe('pending queues tabs', () => {
  it('navigates from conflicts to the loose queue by the Avulsas tab', async () => {
    renderWithProviders(<Routed />, { sdk: sdk(), initialEntries: ['/pendencias/conflitos'] })
    await screen.findByText('Sem conflitos em aberto. Tudo conciliado.')
    await userEvent.click(screen.getByRole('link', { name: 'Avulsas' }))
    expect(
      await screen.findByText('Nenhuma coleta avulsa aguardando. Tudo vinculado.'),
    ).toBeInTheDocument()
  })

  it('offers the way back to conflicts from the loose queue', async () => {
    renderWithProviders(<Routed />, { sdk: sdk(), initialEntries: ['/pendencias/avulsas'] })
    await screen.findByText('Nenhuma coleta avulsa aguardando. Tudo vinculado.')
    await userEvent.click(screen.getByRole('link', { name: 'Conflitos' }))
    expect(await screen.findByText('Sem conflitos em aberto. Tudo conciliado.')).toBeInTheDocument()
  })
})
