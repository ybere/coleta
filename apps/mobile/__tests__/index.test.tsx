import type { Sdk } from '@coleta/sdk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitForElementToBeRemoved } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import LocalitiesScreen from '../app/index'
import { SdkProvider } from '../providers/app'

// The SDK arrives by context, so the test injects a fake client instead of mocking the module — no network.
const localitiesMock = jest.fn()
const sdk = { catalog: { localities: localitiesMock } } as unknown as Sdk

// RNTL 14: render() is async — it awaits React's concurrent commit before handing back the queries.
async function renderWithClient(ui: ReactElement) {
  // gcTime:0 so no cache-GC timer survives the test and keeps the jest worker alive.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(
    <SdkProvider sdk={sdk}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </SdkProvider>,
  )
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

    await renderWithClient(<LocalitiesScreen />)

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

    await renderWithClient(<LocalitiesScreen />)

    expect(await screen.findByText('Sítio Boa Vista')).toBeTruthy()
    expect(screen.getByText('Fazenda Lua')).toBeTruthy()
    expect(screen.getByText('3 produtores')).toBeTruthy()
    expect(localitiesMock).toHaveBeenCalledWith({ include_count: true })
  })

  it('shows an empty state when there are no localities', async () => {
    localitiesMock.mockResolvedValue({ items: [], next_cursor: null })

    await renderWithClient(<LocalitiesScreen />)

    expect(await screen.findByText('Nenhuma localidade encontrada.')).toBeTruthy()
  })
})
