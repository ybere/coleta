import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider } from './AuthProvider'
import { RequireAuth } from './RequireAuth'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'

const sdkWithCompanies = (companies: unknown[]) =>
  ({
    tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn() },
    auth: {
      myCompanies: vi.fn().mockResolvedValue({ companies }),
      issueAccessToken: vi.fn().mockResolvedValue({
        access_token: 'x',
        expires_in: 900,
        company_id: COMPANY,
        roles: ['admin'],
      }),
      endSession: vi.fn(),
    },
    access: {},
  }) as never

const renderGuarded = (sdk: never) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SdkProvider sdk={sdk}>
        <AuthProvider>
          <RequireAuth>
            <p>protected content</p>
          </RequireAuth>
        </AuthProvider>
      </SdkProvider>
    </QueryClientProvider>,
  )

describe('RequireAuth', () => {
  beforeEach(() => localStorage.clear())

  it('shows the login screen when signed out', async () => {
    const sdk = {
      tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn() },
      auth: { myCompanies: vi.fn().mockRejectedValue({ status: 401 }) },
      access: {},
    } as never

    renderGuarded(sdk)

    expect(await screen.findByRole('heading', { name: /entrar/i })).toBeInTheDocument()
    expect(screen.queryByText('protected content')).not.toBeInTheDocument()
  })

  it('renders the content once a company is scoped', async () => {
    renderGuarded(
      sdkWithCompanies([
        { company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true },
      ]),
    )

    expect(await screen.findByText('protected content')).toBeInTheDocument()
  })

  it('asks which company when there are several', async () => {
    renderGuarded(
      sdkWithCompanies([
        { company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true },
        {
          company_id: '01890a5d-ac96-774b-bcce-b302099a8002',
          name: 'Rival',
          roles: ['driver'],
          active: true,
        },
      ]),
    )

    expect(await screen.findByRole('button', { name: /boa vista/i })).toBeInTheDocument()
    expect(screen.queryByText('protected content')).not.toBeInTheDocument()
  })

  it('tells a user with no company that they have none, instead of a blank screen', async () => {
    renderGuarded(sdkWithCompanies([]))

    await waitFor(() =>
      expect(screen.getByText(/você ainda não faz parte de nenhuma empresa/i)).toBeInTheDocument(),
    )
  })
})
