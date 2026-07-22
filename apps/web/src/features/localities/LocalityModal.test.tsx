import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'

import { LocalityModal } from './LocalityModal'

const localityMock = vi.fn()
const createLocality = vi.fn()
const patchLocality = vi.fn()

// The SDK arrives by context, so the test injects a fake client instead of mocking the module.
const sdk = { catalog: { locality: localityMock, createLocality, patchLocality } }

const renderModal = (localityId: string | null, onClose = vi.fn()) =>
  renderWithProviders(<LocalityModal localityId={localityId} onClose={onClose} />, { sdk })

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
  // Both writes answer with the locality itself now.
  createLocality.mockReset().mockResolvedValue(detail)
  patchLocality.mockReset().mockResolvedValue(detail)
})

describe('LocalityModal (edit)', () => {
  it('never renders raw lat/lng numerals, showing "Localização definida" instead', async () => {
    renderModal(LOCALITY_ID)
    expect(await screen.findByText('Localização definida')).toBeInTheDocument()
    expect(screen.queryByText(/-23\.5505/)).not.toBeInTheDocument()
    expect(screen.queryByText(/-46\.6333/)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain('-23.5505')
    expect(document.body.textContent).not.toContain('-46.6333')
  })

  it('renders linked_producers as chips', async () => {
    renderModal(LOCALITY_ID)
    expect(await screen.findByText('Sítio Boa Vista')).toBeInTheDocument()
  })

  it('PATCHes the locality on Save when the name changed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderModal(LOCALITY_ID, onClose)
    await screen.findByText('Localização definida')
    const nameInput = screen.getByLabelText('Nome')
    await user.clear(nameInput)
    await user.type(nameInput, 'Vale Verde Atualizado')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => {
      expect(patchLocality).toHaveBeenCalledWith(
        LOCALITY_ID,
        expect.objectContaining({ name: 'Vale Verde Atualizado' }),
      )
    })
    expect(createLocality).not.toHaveBeenCalled()
  })

  it('skips the PATCH and just closes when nothing changed (no-op)', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderModal(LOCALITY_ID, onClose)
    await screen.findByText('Localização definida')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(patchLocality).not.toHaveBeenCalled()
  })
})

describe('LocalityModal (create)', () => {
  it('POSTs the collection on Save', async () => {
    const user = userEvent.setup()
    renderModal(null)
    await user.type(screen.getByLabelText('Nome'), 'Nova Fazenda')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => {
      expect(createLocality).toHaveBeenCalledWith(expect.objectContaining({ name: 'Nova Fazenda' }))
    })
    expect(localityMock).not.toHaveBeenCalled()
    expect(patchLocality).not.toHaveBeenCalled()
  })
})
