import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { LocalitiesList } from './LocalitiesList'
import { useLocalitiesUi } from './store'

const localitiesMock = vi.fn()

// The SDK arrives by context, so the test injects a fake client instead of mocking the module.
const sdk = {
  catalog: {
    localities: localitiesMock,
    locality: vi.fn().mockResolvedValue({
      locality_id: '018f0000-0000-7000-8000-0000000000aa',
      name: 'Vale Verde',
      linked_producers: [],
    }),
  },
}

const result = {
  items: [
    { locality_id: '018f0000-0000-7000-8000-0000000000aa', name: 'Vale Verde', producers_count: 5 },
    { locality_id: '018f0000-0000-7000-8000-0000000000bb', name: 'Serra Azul', producers_count: 0 },
  ],
  next_cursor: null,
}

beforeEach(() => {
  useLocalitiesUi.setState({ creating: false, editingId: null })
  localitiesMock.mockReset().mockResolvedValue(result)
})

describe('LocalitiesList', () => {
  it('renders each locality with its producers_count', async () => {
    renderWithProviders(<LocalitiesList />, { sdk })
    expect(await screen.findByText('Vale Verde')).toBeInTheDocument()
    expect(screen.getByText('5 produtores')).toBeInTheDocument()
    expect(screen.getByText('0 produtores')).toBeInTheDocument()
  })

  it('requests the localities with the producers count included', async () => {
    renderWithProviders(<LocalitiesList />, { sdk })
    await screen.findByText('Vale Verde')
    expect(localitiesMock).toHaveBeenCalledWith({ include_count: true })
  })

  it('opens the create modal when clicking the new locality button', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LocalitiesList />, { sdk })
    await screen.findByText('Vale Verde')
    await user.click(screen.getByRole('button', { name: 'Nova localidade' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Nova localidade')
  })
})
