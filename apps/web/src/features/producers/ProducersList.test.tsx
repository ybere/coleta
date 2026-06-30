import type { ProducersResult } from '@coleta/contracts'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'

const producersMock = vi.fn()

vi.mock('../../lib/sdk', () => ({
  sdk: { catalog: { producers: (...args: unknown[]) => producersMock(...args) } },
}))

import { ProducersList } from './ProducersList'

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
    renderWithProviders(<ProducersList />)
    expect(await screen.findByText('Sítio Boa Vista')).toBeInTheDocument()
    expect(screen.getByText('Vale Verde')).toBeInTheDocument()
  })

  it('shows the active_total badge from the result', async () => {
    renderWithProviders(<ProducersList />)
    await screen.findByText('Sítio Boa Vista')
    expect(screen.getByTestId('active-total-badge')).toHaveTextContent('7')
  })

  it('calls the SDK with the search term when typing', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ProducersList />)
    await screen.findByText('Sítio Boa Vista')
    await user.type(screen.getByPlaceholderText('Buscar produtor'), 'boa')
    await waitFor(() => {
      expect(producersMock).toHaveBeenCalledWith({ search: 'boa' })
    })
  })

  it('calls the SDK with active=true when toggling the active filter', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ProducersList />)
    await screen.findByText('Sítio Boa Vista')
    await user.click(screen.getByRole('checkbox', { name: 'Apenas ativos' }))
    await waitFor(() => {
      expect(producersMock).toHaveBeenCalledWith({ active: true })
    })
  })

  it('shows an empty state when there are no producers', async () => {
    producersMock.mockResolvedValue({ items: [], next_cursor: null, active_total: 0 })
    renderWithProviders(<ProducersList />)
    expect(await screen.findByText('Nenhum produtor encontrado')).toBeInTheDocument()
  })
})

describe('ProducersList navigation', () => {
  it('clicking "Novo produtor" navigates to /producers/new', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <Routes>
        <Route path="/producers" element={<ProducersList />} />
        <Route path="/producers/new" element={<div>form-new</div>} />
      </Routes>,
      { initialEntries: ['/producers'] },
    )
    await screen.findByText('Sítio Boa Vista')
    await user.click(screen.getByRole('button', { name: 'Novo produtor' }))
    expect(screen.getByText('form-new')).toBeInTheDocument()
  })

  it('clicking a producer row navigates to /producers/:id', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <Routes>
        <Route path="/producers" element={<ProducersList />} />
        <Route path="/producers/:id" element={<div>form-edit</div>} />
      </Routes>,
      { initialEntries: ['/producers'] },
    )
    await screen.findByText('Sítio Boa Vista')
    await user.click(screen.getByText('Sítio Boa Vista'))
    expect(screen.getByText('form-edit')).toBeInTheDocument()
  })
})
