import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitForElementToBeRemoved } from '@testing-library/react-native'
import type { ReactElement } from 'react'

// Mock the SDK module — no network. localities is a jest.fn we control per test.
jest.mock('../lib/sdk', () => ({
  sdk: { catalog: { localities: jest.fn() } },
}))

import LocalitiesScreen from '../app/index'
import { sdk } from '../lib/sdk'

const localitiesMock = sdk.catalog.localities as jest.MockedFunction<typeof sdk.catalog.localities>

function renderWithClient(ui: ReactElement) {
  // gcTime:0 so no cache-GC timer survives the test and keeps the jest worker alive.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe('LocalitiesScreen (T17 online localities list)', () => {
  beforeEach(() => {
    localitiesMock.mockReset()
  })

  it('shows a loading state before the query resolves', async () => {
    let resolve: (value: { items: never[]; next_cursor: null }) => void = () => {}
    localitiesMock.mockReturnValue(
      new Promise((r) => {
        resolve = r
      }),
    )

    renderWithClient(<LocalitiesScreen />)

    expect(screen.getByText('Carregando localidades...')).toBeTruthy()

    resolve({ items: [], next_cursor: null })
    await waitForElementToBeRemoved(() => screen.queryByText('Carregando localidades...'))
  })

  it('renders each locality name and its producers count', async () => {
    localitiesMock.mockResolvedValue({
      items: [
        {
          locality_id: '0192a7c1-0000-7000-8000-000000000001',
          name: 'Sítio Boa Vista',
          producers_count: 3,
        },
        {
          locality_id: '0192a7c1-0000-7000-8000-000000000002',
          name: 'Fazenda Lua',
          producers_count: 0,
        },
      ],
      next_cursor: null,
    })

    renderWithClient(<LocalitiesScreen />)

    expect(await screen.findByText('Sítio Boa Vista')).toBeTruthy()
    expect(screen.getByText('Fazenda Lua')).toBeTruthy()
    expect(screen.getByText('3 produtores')).toBeTruthy()
    expect(sdk.catalog.localities).toHaveBeenCalledWith({ include_count: true })
  })

  it('shows an empty state when there are no localities', async () => {
    localitiesMock.mockResolvedValue({ items: [], next_cursor: null })

    renderWithClient(<LocalitiesScreen />)

    expect(await screen.findByText('Nenhuma localidade encontrada.')).toBeTruthy()
  })
})
