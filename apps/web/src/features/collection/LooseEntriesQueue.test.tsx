import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { LooseEntriesQueue } from './LooseEntriesQueue'

const looseEntries = vi.fn()
const resolveLooseEntry = vi.fn()
const producers = vi.fn()
const localities = vi.fn()
const createProducer = vi.fn()
const ENTRY = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const PRODUCER = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const LOCALITY = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'

beforeEach(() => {
  looseEntries.mockReset().mockResolvedValue({
    items: [
      {
        entry_id: ENTRY,
        liters: 120,
        collection_date: '2026-06-16',
        occurred_at: '2026-06-16T13:42:00.000Z',
        note: 'Sítio do João',
        lat: null,
        lng: null,
        locality_name: 'Comunidade Pé de Serra',
        driver: { id: 'd1', name: 'Antônio Silva' },
        route: { id: 'r1', name: 'Rota Terça · Sul' },
      },
    ],
    next_cursor: null,
    pending_total: 1,
    pending_liters: 120,
  })
  resolveLooseEntry.mockReset().mockResolvedValue({
    items: [],
    next_cursor: null,
    pending_total: 0,
    pending_liters: 0,
  })
  // Contract field names (`producer_id`, `locality_id`) — the brief's fixtures said `id`, which
  // does not exist on producerListItem/localityListItem and would render every option valueless.
  producers.mockReset().mockResolvedValue({
    items: [
      {
        producer_id: PRODUCER,
        name: 'José Pereira',
        locality: { id: LOCALITY, name: 'Pé de Serra' },
        active: true,
      },
    ],
    next_cursor: null,
  })
  localities.mockReset().mockResolvedValue({
    items: [{ locality_id: LOCALITY, name: 'Pé de Serra', producers_count: 3 }],
    next_cursor: null,
  })
  createProducer.mockReset().mockResolvedValue({ producer_id: PRODUCER, name: 'Novo Produtor' })
})

const render = () =>
  renderWithProviders(<LooseEntriesQueue />, {
    sdk: {
      collection: { looseEntries, resolveLooseEntry },
      catalog: { producers, localities, createProducer },
    },
  })

describe('LooseEntriesQueue', () => {
  it('lists what is out of the total, with the driver context (tela 27)', async () => {
    render()
    expect(await screen.findByText('Sítio do João')).toBeInTheDocument()
    expect(screen.getByText('120 L')).toBeInTheDocument()
    expect(screen.getByText('Antônio Silva · Rota Terça · Sul')).toBeInTheDocument()
    expect(screen.getByText('1 coleta · 120 L fora do total')).toBeInTheDocument()
  })

  it('links a collection to an existing producer (F10)', async () => {
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Vincular a produtor' }))
    await userEvent.selectOptions(screen.getByLabelText('Produtor'), PRODUCER)
    await userEvent.click(screen.getByRole('button', { name: 'Vincular coleta' }))
    // The fake is the SDK, so it receives the CONTRACT body the hook built, not the hook's own input.
    expect(resolveLooseEntry).toHaveBeenCalledWith(
      ENTRY,
      expect.objectContaining({ action: 'link', producer_id: PRODUCER }),
    )
  })

  it('creates the producer first, then links — two calls, in that order', async () => {
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Criar produtor e vincular' }))
    await userEvent.type(screen.getByLabelText('Nome do produtor'), 'Novo Produtor')
    await userEvent.selectOptions(screen.getByLabelText('Localidade'), LOCALITY)
    await userEvent.click(screen.getByRole('button', { name: 'Criar e vincular' }))
    expect(createProducer).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Novo Produtor', locality_id: LOCALITY }),
    )
    expect(resolveLooseEntry).toHaveBeenCalledWith(
      ENTRY,
      expect.objectContaining({ action: 'link', producer_id: PRODUCER }),
    )
  })

  it('surfaces a failed producer creation and sends no link', async () => {
    createProducer.mockRejectedValue(new Error('offline'))
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Criar produtor e vincular' }))
    await userEvent.type(screen.getByLabelText('Nome do produtor'), 'Novo Produtor')
    await userEvent.selectOptions(screen.getByLabelText('Localidade'), LOCALITY)
    await userEvent.click(screen.getByRole('button', { name: 'Criar e vincular' }))
    expect(
      await screen.findByText('Não foi possível criar o produtor. Tente de novo.'),
    ).toBeInTheDocument()
    expect(resolveLooseEntry).not.toHaveBeenCalled()
    // The form stays open for the retry — nothing was created, so retrying is safe.
    expect(screen.getByRole('button', { name: 'Criar e vincular' })).toBeInTheDocument()
  })

  /**
   * The create half PERSISTED: closing the form and letting the operator start over would mint a
   * second uuidv7 and a duplicate producer in the catalog. The retry must send only the missing
   * half — the link — with the already-created producer preserved and pre-selected.
   */
  it('keeps the created producer when the link fails — a retry never creates a duplicate', async () => {
    const NEW_PRODUCER = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a04'
    createProducer.mockResolvedValue({ producer_id: NEW_PRODUCER, name: 'Novo Produtor' })
    resolveLooseEntry.mockRejectedValueOnce(new Error('offline'))
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Criar produtor e vincular' }))
    await userEvent.type(screen.getByLabelText('Nome do produtor'), 'Novo Produtor')
    await userEvent.selectOptions(screen.getByLabelText('Localidade'), LOCALITY)
    await userEvent.click(screen.getByRole('button', { name: 'Criar e vincular' }))
    expect(
      await screen.findByText('Produtor criado, mas o vínculo falhou. Vincule novamente.'),
    ).toBeInTheDocument()
    // The link form opens with the created producer pre-selected, even though the producers list
    // (not yet refetched) does not carry it.
    expect(screen.getByLabelText('Produtor')).toHaveValue(NEW_PRODUCER)
    expect(screen.getByRole('option', { name: 'Novo Produtor' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Vincular coleta' }))
    expect(resolveLooseEntry).toHaveBeenLastCalledWith(
      ENTRY,
      expect.objectContaining({ action: 'link', producer_id: NEW_PRODUCER }),
    )
    // One creation total: the retry reused the producer instead of minting another uuidv7.
    expect(createProducer).toHaveBeenCalledTimes(1)
  })

  it('discards without a producer — the ledger keeps the record either way', async () => {
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar' }))
    expect(resolveLooseEntry).toHaveBeenCalledWith(
      ENTRY,
      expect.objectContaining({ action: 'discard' }),
    )
  })

  /**
   * The two most destructive actions of this screen used to be MUTE. `link` fired the mutation with
   * no `onError` and closed the form unconditionally: a refused link left the collection in the queue
   * with no explanation, and the operator's only reading is that it worked. The error state and the
   * `role="alert"` were already there — only `createAndLink` ever wrote to them.
   */
  it('announces a refused link and keeps the form open for the retry', async () => {
    resolveLooseEntry.mockRejectedValue(new Error('offline'))
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Vincular a produtor' }))
    await userEvent.selectOptions(screen.getByLabelText('Produtor'), PRODUCER)
    await userEvent.click(screen.getByRole('button', { name: 'Vincular coleta' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível vincular a coleta. Tente de novo.',
    )
    // Still selected and still on screen: closing the form would send the operator back to the start
    // of a decision that never happened.
    expect(screen.getByLabelText('Produtor')).toHaveValue(PRODUCER)
  })

  /** The successful link is what closes the form — never the click. */
  it('closes the link form only once the server accepted it', async () => {
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Vincular a produtor' }))
    await userEvent.selectOptions(screen.getByLabelText('Produtor'), PRODUCER)
    await userEvent.click(screen.getByRole('button', { name: 'Vincular coleta' }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Vincular coleta' })).not.toBeInTheDocument(),
    )
  })

  /**
   * `Descartar` is the arm that writes a superseding zero and DESTROYS the attribution. A failure it
   * never reports is the worst silence on the screen: the row stays, and the operator either walks
   * away believing the milk was written off, or clicks again.
   */
  it('announces a refused discard instead of failing silently', async () => {
    resolveLooseEntry.mockRejectedValue(new Error('offline'))
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível descartar a coleta. Tente de novo.',
    )
  })

  it('shows the settled empty state', async () => {
    looseEntries.mockResolvedValue({
      items: [],
      next_cursor: null,
      pending_total: 0,
      pending_liters: 0,
    })
    render()
    expect(
      await screen.findByText('Nenhuma coleta avulsa aguardando. Tudo vinculado.'),
    ).toBeInTheDocument()
  })

  /**
   * The empty queue is the GOOD news of this screen, which is exactly why a failed read must never
   * borrow its sentence: "Tudo vinculado." sends the admin away while collections that never reached
   * a producer's total — and therefore a payment — sit unresolved on the server.
   */
  it('reads as a failure when the queue cannot load, never as settled', async () => {
    looseEntries.mockRejectedValue(new Error('network down'))
    render()
    expect(
      await screen.findByText('Não foi possível carregar as coletas avulsas.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Nenhuma coleta avulsa aguardando. Tudo vinculado.'),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Carregando...')).not.toBeInTheDocument()
  })
})
