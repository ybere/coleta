import type { ProducersResult } from '@coleta/contracts'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { ProducersList } from './ProducersList'

const producersMock = vi.fn()

// The SDK arrives by context, so the test injects a fake client instead of mocking the module.
const sdk = { catalog: { producers: producersMock } }

const renderList = (ui: ReactElement, initialEntries?: string[]) =>
  renderWithProviders(ui, { sdk, initialEntries })

const result: ProducersResult = {
  items: [
    {
      producer_id: '018f0000-0000-7000-8000-000000000001',
      name: 'Sítio Boa Vista',
      locality: { id: '018f0000-0000-7000-8000-0000000000aa', name: 'Vale Verde' },
      active: true,
    },
  ],
  next_cursor: null,
  active_total: 7,
}

beforeEach(() => {
  producersMock.mockReset()
  producersMock.mockResolvedValue(result)
})

describe('ProducersList', () => {
  it('renders a row with the producer name and its locality name', async () => {
    renderList(<ProducersList />)
    expect(await screen.findByText('Sítio Boa Vista')).toBeInTheDocument()
    expect(screen.getByText('Vale Verde')).toBeInTheDocument()
  })

  it('shows the active_total badge from the result', async () => {
    renderList(<ProducersList />)
    await screen.findByText('Sítio Boa Vista')
    expect(screen.getByTestId('active-total-badge')).toHaveTextContent('7')
  })

  it('calls the SDK with the search term when typing', async () => {
    const user = userEvent.setup()
    renderList(<ProducersList />)
    await screen.findByText('Sítio Boa Vista')
    await user.type(screen.getByPlaceholderText('Buscar produtor'), 'boa')
    await waitFor(() => {
      expect(producersMock).toHaveBeenCalledWith({ search: 'boa' })
    })
  })

  it('calls the SDK with active=true when toggling the active filter', async () => {
    const user = userEvent.setup()
    renderList(<ProducersList />)
    await screen.findByText('Sítio Boa Vista')
    await user.click(screen.getByRole('checkbox', { name: 'Apenas ativos' }))
    await waitFor(() => {
      expect(producersMock).toHaveBeenCalledWith({ active: true })
    })
  })

  it('shows an empty state when there are no producers', async () => {
    producersMock.mockResolvedValue({ items: [], next_cursor: null, active_total: 0 })
    renderList(<ProducersList />)
    expect(await screen.findByText('Nenhum produtor encontrado')).toBeInTheDocument()
  })
})

describe('ProducersList navigation', () => {
  it('clicking "Novo produtor" navigates to /producers/new', async () => {
    const user = userEvent.setup()
    renderList(
      <Routes>
        <Route path="/producers" element={<ProducersList />} />
        <Route path="/producers/new" element={<div>form-new</div>} />
      </Routes>,
      ['/producers'],
    )
    await screen.findByText('Sítio Boa Vista')
    await user.click(screen.getByRole('button', { name: 'Novo produtor' }))
    expect(screen.getByText('form-new')).toBeInTheDocument()
  })

  it('clicking a producer row navigates to /producers/:id', async () => {
    const user = userEvent.setup()
    renderList(
      <Routes>
        <Route path="/producers" element={<ProducersList />} />
        <Route path="/producers/:id" element={<div>form-edit</div>} />
      </Routes>,
      ['/producers'],
    )
    await screen.findByText('Sítio Boa Vista')
    await user.click(screen.getByText('Sítio Boa Vista'))
    expect(screen.getByText('form-edit')).toBeInTheDocument()
  })
})
