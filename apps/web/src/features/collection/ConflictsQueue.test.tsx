import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { ConflictsQueue } from './ConflictsQueue'

const conflicts = vi.fn()
const resolveConflict = vi.fn()
const P1 = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const P2 = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const E1 = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a11'
const E2 = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a12'

const measurement = (entryId: string, liters: number, name: string) => ({
  entry_id: entryId,
  liters,
  driver: { id: `${entryId}-d`, name },
  route_name: 'Rota Quinta',
  recorded_at: '2026-06-11T11:14:00.000Z',
})

beforeEach(() => {
  conflicts.mockReset().mockResolvedValue({
    items: [
      {
        collection_date: '2026-06-11',
        producer: { id: P1, name: 'João Mendes' },
        locality_name: 'Sítio Três Lagoas',
        measurements: [measurement(E1, 245, 'Antônio Silva'), measurement(E2, 230, 'Carla Nunes')],
      },
      {
        collection_date: '2026-06-09',
        producer: { id: P2, name: 'Sebastião Alves' },
        locality_name: 'Sítio Três Lagoas',
        measurements: [
          measurement('e3', 310, 'Antônio Silva'),
          measurement('e4', 295, 'Carla Nunes'),
        ],
      },
    ],
    next_cursor: null,
    pending_total: 2,
  })
  resolveConflict.mockReset().mockResolvedValue({ items: [], next_cursor: null, pending_total: 0 })
})

const render = () =>
  renderWithProviders(<ConflictsQueue />, { sdk: { collection: { conflicts, resolveConflict } } })

describe('ConflictsQueue', () => {
  it('groups the conflicts into one independent block per day (F9)', async () => {
    render()
    expect(await screen.findByText('11/06/2026')).toBeInTheDocument()
    expect(screen.getByText('09/06/2026')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Confirmar valores deste dia' })).toHaveLength(2)
  })

  it('offers every measurement plus the dairy value, as a radio group per producer', async () => {
    render()
    const card = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    expect(within(card).getByRole('radio', { name: /Antônio Silva.*245/ })).toBeInTheDocument()
    expect(within(card).getByRole('radio', { name: /Carla Nunes.*230/ })).toBeInTheDocument()
    expect(within(card).getByRole('radio', { name: 'Valor do laticínio' })).toBeInTheDocument()
  })

  it('confirms a chosen measurement by its entry id, never by its number', async () => {
    render()
    const card = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    await userEvent.click(within(card).getByRole('radio', { name: /Carla Nunes.*230/ }))
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Confirmar valores deste dia' })[0] as HTMLElement,
    )
    expect(resolveConflict).toHaveBeenCalledWith(
      expect.objectContaining({
        producer_id: P1,
        collection_date: '2026-06-11',
        source_entry_id: E2,
      }),
    )
  })

  it('sends the typed dairy value, and refuses to confirm it empty', async () => {
    render()
    const card = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    await userEvent.click(within(card).getByRole('radio', { name: 'Valor do laticínio' }))
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Confirmar valores deste dia' })[0] as HTMLElement,
    )
    expect(resolveConflict).not.toHaveBeenCalled()
    expect(screen.getByText('Informe o valor do laticínio antes de confirmar')).toBeInTheDocument()

    await userEvent.type(within(card).getByLabelText('Litros do laticínio'), '240')
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Confirmar valores deste dia' })[0] as HTMLElement,
    )
    expect(resolveConflict).toHaveBeenCalledWith(expect.objectContaining({ liters: 240 }))
  })

  it('shows the reconciled empty state', async () => {
    conflicts.mockResolvedValue({ items: [], next_cursor: null, pending_total: 0 })
    render()
    expect(await screen.findByText('Sem conflitos em aberto. Tudo conciliado.')).toBeInTheDocument()
  })

  /**
   * The empty queue is the GOOD news of this screen, which is exactly why a failed read must never
   * borrow its sentence: "Tudo conciliado." sends the admin away while an unresolved conflict —
   * milk attributed to the wrong producer, and therefore the wrong payment — sits on the server.
   */
  it('reads as a failure when the queue cannot load, never as reconciled', async () => {
    conflicts.mockRejectedValue(new Error('network down'))
    render()
    expect(await screen.findByText('Não foi possível carregar os conflitos.')).toBeInTheDocument()
    expect(screen.queryByText('Sem conflitos em aberto. Tudo conciliado.')).not.toBeInTheDocument()
    expect(screen.queryByText('Carregando...')).not.toBeInTheDocument()
  })

  /**
   * A run-less part IS the dairy's earlier resolution (F9): it has no driver and no route by
   * contract, it counts as a part of its own, and hiding it would make the list contradict
   * `pending_total`. The row names the absence and stays selectable like any other measurement.
   */
  it('renders the dairy earlier resolution — no driver, no route — as its own selectable row', async () => {
    conflicts.mockResolvedValue({
      items: [
        {
          collection_date: '2026-06-11',
          producer: { id: P1, name: 'João Mendes' },
          locality_name: 'Sítio Três Lagoas',
          measurements: [
            measurement(E1, 245, 'Antônio Silva'),
            {
              entry_id: E2,
              liters: 240,
              driver: null,
              route_name: null,
              recorded_at: '2026-06-11T18:00:00.000Z',
            },
          ],
        },
      ],
      next_cursor: null,
      pending_total: 1,
    })
    render()
    const card = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    expect(within(card).getByText('Laticínio · resolução anterior')).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('radio', { name: 'Laticínio · 240 L' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar valores deste dia' }))
    expect(resolveConflict).toHaveBeenCalledWith(expect.objectContaining({ source_entry_id: E2 }))
  })

  /**
   * The API ships the parts oldest-first, so a pre-selected default would let one click silently
   * promote the OLDEST record for every card the admin never inspected — under a header that says
   * nothing is discarded alone. The friction is the feature: no radio comes checked, and the day
   * only confirms once every card carries an explicit decision.
   */
  it('requires an explicit choice on every card before the day confirms', async () => {
    conflicts.mockResolvedValue({
      items: [
        {
          collection_date: '2026-06-11',
          producer: { id: P1, name: 'João Mendes' },
          locality_name: 'Sítio Três Lagoas',
          measurements: [
            measurement(E1, 245, 'Antônio Silva'),
            measurement(E2, 230, 'Carla Nunes'),
          ],
        },
        {
          collection_date: '2026-06-11',
          producer: { id: P2, name: 'Sebastião Alves' },
          locality_name: 'Sítio Três Lagoas',
          measurements: [
            measurement('e3', 310, 'Antônio Silva'),
            measurement('e4', 295, 'Carla Nunes'),
          ],
        },
      ],
      next_cursor: null,
      pending_total: 2,
    })
    render()
    const joao = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0)
    const confirm = screen.getByRole('button', { name: 'Confirmar valores deste dia' })
    expect(confirm).toBeDisabled()
    await userEvent.click(within(joao).getByRole('radio', { name: /Antônio Silva.*245/ }))
    expect(confirm).toBeDisabled()
    const sebastiao = screen.getByRole('radiogroup', { name: 'Sebastião Alves' })
    await userEvent.click(within(sebastiao).getByRole('radio', { name: /Carla Nunes.*295/ }))
    expect(confirm).toBeEnabled()
  })

  /**
   * A refused resolution must never look like a confirmed one: the server refuses a second
   * resolution for an already-resolved pair, and the network can drop the first. Silence after the
   * click reads as success on the most expensive decision of the domain.
   */
  it('announces a refused confirmation instead of failing silently', async () => {
    resolveConflict.mockRejectedValue(new Error('no conflict for this producer and date'))
    render()
    const card = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    await userEvent.click(within(card).getByRole('radio', { name: /Carla Nunes.*230/ }))
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Confirmar valores deste dia' })[0] as HTMLElement,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível confirmar os valores. Tente de novo.',
    )
  })

  /**
   * D6 is defeated by RETAINED STATE, not by markup. `choices` is keyed by (day, producer) — stable
   * and reusable — and a resolved pair legitimately RE-OPENS when a late entry arrives from a third
   * run (D2). Admin confirms 11/06, leaves the tab, a late entry lands, the refetch brings the pair
   * back — and the card renders PRE-SELECTED with the day button enabled. One click then promotes a
   * decision taken about a ledger that no longer exists, on a card nobody looked at. The choice must
   * die with the confirmation that consumed it.
   */
  it('forgets the day choices once confirmed, so a re-opened pair is undecided again', async () => {
    render()
    const card = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    await userEvent.click(within(card).getByRole('radio', { name: /Carla Nunes.*230/ }))
    const confirm = screen.getAllByRole('button', {
      name: 'Confirmar valores deste dia',
    })[0] as HTMLElement
    await userEvent.click(confirm)
    expect(resolveConflict).toHaveBeenCalledTimes(1)

    // The invalidation refetches, and the same pair comes back — exactly what a late entry from a
    // third run produces. Nothing about that new pair was decided.
    await waitFor(() => {
      expect(
        within(screen.getByRole('radiogroup', { name: 'João Mendes' })).queryAllByRole('radio', {
          checked: true,
        }),
      ).toHaveLength(0)
    })
    expect(screen.getAllByRole('button', { name: 'Confirmar valores deste dia' })[0]).toBeDisabled()
  })

  /** The neighbour block's decision is NOT consumed by the confirmation of another day. */
  it('keeps the other day choices when one day is confirmed', async () => {
    render()
    const joao = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    const sebastiao = screen.getByRole('radiogroup', { name: 'Sebastião Alves' })
    await userEvent.click(within(joao).getByRole('radio', { name: /Carla Nunes.*230/ }))
    await userEvent.click(within(sebastiao).getByRole('radio', { name: /Carla Nunes.*295/ }))
    const buttons = screen.getAllByRole('button', { name: 'Confirmar valores deste dia' })
    await userEvent.click(buttons[0] as HTMLElement)

    await waitFor(() => {
      expect(
        within(screen.getByRole('radiogroup', { name: 'João Mendes' })).queryAllByRole('radio', {
          checked: true,
        }),
      ).toHaveLength(0)
    })
    expect(
      within(screen.getByRole('radiogroup', { name: 'Sebastião Alves' })).getByRole('radio', {
        name: /Carla Nunes.*295/,
      }),
    ).toBeChecked()
  })

  /**
   * The subtle half of the per-day error decision: confirming one day clears THAT day's error and
   * no other. A clear-everything implementation would pass every other case and quietly delete the
   * neighbour block's refusal.
   */
  it('clears only the confirmed day error, never the neighbour block one', async () => {
    render()
    const joao = await screen.findByRole('radiogroup', { name: 'João Mendes' })
    const sebastiao = screen.getByRole('radiogroup', { name: 'Sebastião Alves' })
    await userEvent.click(within(joao).getByRole('radio', { name: 'Valor do laticínio' }))
    await userEvent.click(within(sebastiao).getByRole('radio', { name: 'Valor do laticínio' }))
    const buttons = screen.getAllByRole('button', { name: 'Confirmar valores deste dia' })
    await userEvent.click(buttons[0] as HTMLElement)
    await userEvent.click(buttons[1] as HTMLElement)
    expect(screen.getAllByText('Informe o valor do laticínio antes de confirmar')).toHaveLength(2)

    await userEvent.type(within(joao).getByLabelText('Litros do laticínio'), '240')
    await userEvent.click(buttons[0] as HTMLElement)
    expect(resolveConflict).toHaveBeenCalledWith(expect.objectContaining({ producer_id: P1 }))
    expect(screen.getAllByText('Informe o valor do laticínio antes de confirmar')).toHaveLength(1)
  })
})
