import { UUID_V7_RE } from '@coleta/contracts'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { RunDetail } from './RunDetail'

const run = vi.fn()
const correctEntry = vi.fn()
const finalize = vi.fn()
const reopen = vi.fn()
const RUN_ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const ENTRY = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a04'

const detail = {
  run_id: RUN_ID,
  collection_date: '2026-07-24',
  status: 'in_progress' as const,
  reopened: false,
  finalized_at: null,
  delivery: 'pending' as const,
  route: { id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02', name: 'Rota Sul' },
  driver: { id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03', name: 'Antônio Silva' },
  total_liters: 120,
  recorded_count: 1,
  pending_count: 1,
  localities: [
    {
      locality_id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a05',
      locality_name: 'Pé de Serra',
      subtotal_liters: 120,
      visited: true,
      producers: [
        {
          producer_id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a06',
          name: 'José Pereira',
          liters: 120,
          entry_id: ENTRY,
          replaced: false,
        },
        {
          producer_id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a07',
          name: 'Maria Rocha',
          liters: null,
          entry_id: null,
          replaced: false,
        },
      ],
    },
  ],
  loose_entries: [],
}

function renderDetail() {
  return renderWithProviders(
    <Routes>
      <Route path="/collection/runs/:id" element={<RunDetail />} />
    </Routes>,
    {
      sdk: { collection: { run, correctEntry, finalize, reopen } },
      initialEntries: [`/collection/runs/${RUN_ID}`],
    },
  )
}

beforeEach(() => {
  run.mockReset().mockResolvedValue(detail)
  correctEntry.mockReset().mockResolvedValue(detail)
  finalize.mockReset().mockResolvedValue({ ...detail, status: 'finalized' })
  reopen.mockReset().mockResolvedValue(detail)
})

describe('RunDetail', () => {
  it('shows the total, the locality breakdown and tells 0 from not recorded (F3)', async () => {
    renderDetail()
    expect(await screen.findByText('Rota Sul')).toBeInTheDocument()
    // Day total, locality subtotal and the producer's row coincide by construction here (one recorded
    // producer), so the row is asserted within its listitem — a global getByText would pass even with
    // the producer's value gone, as long as the number showed up SOMEWHERE.
    const recorded = screen.getByRole('listitem', { name: /José Pereira/ })
    expect(within(recorded).getByText('120 L')).toBeInTheDocument()
    expect(screen.getAllByText('120 L')).toHaveLength(3)
    expect(screen.getByText('Pé de Serra')).toBeInTheDocument()
    const pending = screen.getByRole('listitem', { name: /Maria Rocha/ })
    expect(within(pending).getByText('Não registrado')).toBeInTheDocument()
  })

  it('corrects a producer through a new value, never an edit (#22)', async () => {
    renderDetail()
    await userEvent.click(await screen.findByRole('button', { name: 'Corrigir José Pereira' }))
    const field = screen.getByLabelText('Novo valor em litros')
    await userEvent.clear(field)
    await userEvent.type(field, '90')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar correção' }))
    expect(correctEntry).toHaveBeenCalledWith(ENTRY, expect.objectContaining({ liters: 90 }))
    // The id in the PATH is the superseded entry; the `id` in the BODY is the correction event's own
    // fresh uuidv7. A screen that sent the entry id in the body would pass every other assertion and
    // 404 in production — the trap already caught at four other layers of this slice.
    const [, body] = correctEntry.mock.calls[0] as [string, { id: string }]
    expect(body.id).toMatch(UUID_V7_RE)
    expect(body.id).not.toBe(ENTRY)
  })

  it('explains that zero is how a collection is removed', async () => {
    renderDetail()
    await userEvent.click(await screen.findByRole('button', { name: 'Corrigir José Pereira' }))
    expect(
      screen.getByText('Para remover a coleta, registre 0. Nada é apagado.'),
    ).toBeInTheDocument()
  })

  it('finalizes an open run and reopens a closed one — never both at once', async () => {
    const open = renderDetail()
    await userEvent.click(await screen.findByRole('button', { name: 'Finalizar coleta' }))
    expect(finalize).toHaveBeenCalledWith(RUN_ID)
    expect(screen.queryByRole('button', { name: 'Reabrir coleta' })).not.toBeInTheDocument()

    // Unmount before the second render: a still-live first tree could refetch the swapped mock and
    // grow a second "Reabrir coleta" button, turning the findByRole below into a timing flake.
    open.unmount()
    run.mockResolvedValue({
      ...detail,
      status: 'finalized',
      finalized_at: '2026-07-24T18:00:00.000Z',
    })
    renderDetail()
    expect(await screen.findByRole('button', { name: 'Reabrir coleta' })).toBeInTheDocument()
  })

  /**
   * A failed read must not be an eternal "Carregando...": the admin gets no signal that anything
   * went wrong and nothing to retry — the run detail is where corrections happen, so a silent
   * failure here quietly blocks the day's repairs.
   */
  it('says the run could not be loaded when the read fails, never loads forever', async () => {
    run.mockRejectedValue(new Error('network down'))
    renderDetail()
    expect(await screen.findByText('Não foi possível carregar a coleta.')).toBeInTheDocument()
    expect(screen.queryByText('Carregando...')).not.toBeInTheDocument()
  })

  it('lists the run loose collections and says they are out of the total (C6)', async () => {
    run.mockResolvedValue({
      ...detail,
      loose_entries: [
        {
          entry_id: '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a08',
          liters: 90,
          note: 'Sítio do João',
          occurred_at: '2026-07-24T13:00:00.000Z',
          producer_id: null,
        },
      ],
    })
    renderDetail()
    expect(await screen.findByText('Sítio do João')).toBeInTheDocument()
    expect(screen.getByText('Fora do total até ser vinculada')).toBeInTheDocument()
  })
})
