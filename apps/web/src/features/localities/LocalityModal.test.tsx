import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'

const localityMock = vi.fn()
const createLocality = vi.fn()
const describeLocality = vi.fn()

vi.mock('../../lib/sdk', () => ({
  sdk: {
    catalog: {
      locality: (...a: unknown[]) => localityMock(...a),
      createLocality: (...a: unknown[]) => createLocality(...a),
      describeLocality: (...a: unknown[]) => describeLocality(...a),
    },
  },
}))

import { LocalityModal } from './LocalityModal'

const LOCALITY_ID = '018f0000-0000-7000-8000-0000000000aa'
const PRODUCER_ID = '018f0000-0000-7000-8000-000000000001'

const detail = {
  locality_id: LOCALITY_ID,
  name: 'Vale Verde',
  address: 'Estrada Rural km 4',
  lat: -23.5505,
  lng: -46.6333,
  linked_producers: [{ producer_id: PRODUCER_ID, name: 'Sítio Boa Vista' }],
}

beforeEach(() => {
  localityMock.mockReset().mockResolvedValue(detail)
  createLocality.mockReset().mockResolvedValue({ status: 'accepted', id: LOCALITY_ID })
  describeLocality.mockReset().mockResolvedValue({ status: 'accepted', id: LOCALITY_ID })
})

describe('LocalityModal (edit)', () => {
  it('never renders raw lat/lng numerals, showing "Localização definida" instead', async () => {
    renderWithProviders(<LocalityModal localityId={LOCALITY_ID} onClose={vi.fn()} />)
    expect(await screen.findByText('Localização definida')).toBeInTheDocument()
    expect(screen.queryByText(/-23\.5505/)).not.toBeInTheDocument()
    expect(screen.queryByText(/-46\.6333/)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain('-23.5505')
    expect(document.body.textContent).not.toContain('-46.6333')
  })

  it('renders linked_producers as chips', async () => {
    renderWithProviders(<LocalityModal localityId={LOCALITY_ID} onClose={vi.fn()} />)
    expect(await screen.findByText('Sítio Boa Vista')).toBeInTheDocument()
  })

  it('issues a describe-locality command on Save when name changed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(<LocalityModal localityId={LOCALITY_ID} onClose={onClose} />)
    await screen.findByText('Localização definida')
    const nameInput = screen.getByLabelText('Nome')
    await user.clear(nameInput)
    await user.type(nameInput, 'Vale Verde Atualizado')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => {
      expect(describeLocality).toHaveBeenCalledWith(
        expect.objectContaining({ id: LOCALITY_ID, name: 'Vale Verde Atualizado' }),
      )
    })
    expect(createLocality).not.toHaveBeenCalled()
  })

  it('skips describe-locality and just closes when nothing changed (no-op)', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(<LocalityModal localityId={LOCALITY_ID} onClose={onClose} />)
    await screen.findByText('Localização definida')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(describeLocality).not.toHaveBeenCalled()
  })
})

describe('LocalityModal (create)', () => {
  it('issues a create-locality command on Save', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LocalityModal localityId={null} onClose={vi.fn()} />)
    await user.type(screen.getByLabelText('Nome'), 'Nova Fazenda')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => {
      expect(createLocality).toHaveBeenCalledWith(expect.objectContaining({ name: 'Nova Fazenda' }))
    })
    expect(localityMock).not.toHaveBeenCalled()
    expect(describeLocality).not.toHaveBeenCalled()
  })
})
