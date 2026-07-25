import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider } from './AuthProvider'
import { CompanyPicker } from './CompanyPicker'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const OTHER = '01890a5d-ac96-774b-bcce-b302099a8002'

const TWO_COMPANIES = [
  { company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true },
  { company_id: OTHER, name: 'Rival', roles: ['driver'], active: true },
]

const fakeSdk = (over: Record<string, unknown> = {}) =>
  ({
    tokens: {
      getCompanyId: () => undefined,
      setCompanyId: vi.fn(),
      getAccessToken: () => undefined,
    },
    auth: {
      myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }),
      issueAccessToken: vi.fn(),
      endSession: vi.fn().mockResolvedValue({ status: 'accepted' }),
      ...(over.auth as object),
    },
    access: {},
  }) as never

const renderPicker = (sdk: never) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SdkProvider sdk={sdk}>
        <AuthProvider>
          <CompanyPicker />
        </AuthProvider>
      </SdkProvider>
    </QueryClientProvider>,
  )

describe('CompanyPicker', () => {
  beforeEach(() => localStorage.clear())

  it('shows an error and stays mounted when the pick throws', async () => {
    // Two companies, no remembered pick → the gate stops at choosing-company and the picker renders.
    // Choosing one whose mint throws must surface a message, not fail silently.
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }),
        issueAccessToken: vi
          .fn()
          .mockRejectedValue(Object.assign(new Error('boom'), { status: 500 })),
      },
    })

    const user = userEvent.setup()
    renderPicker(sdk)

    await user.click(await screen.findByRole('button', { name: 'Boa Vista' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi possível entrar/i)
    // The picker is still up so the user can retry.
    expect(screen.getByRole('button', { name: 'Boa Vista' })).toBeInTheDocument()
  })

  it('clears the error on a successful retry', async () => {
    const issueAccessToken = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 500 }))
      .mockResolvedValue({
        access_token: 'fresh',
        expires_in: 900,
        company_id: COMPANY,
        roles: ['admin'],
      })
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }),
        issueAccessToken,
      },
    })

    const user = userEvent.setup()
    renderPicker(sdk)

    await user.click(await screen.findByRole('button', { name: 'Boa Vista' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Boa Vista' }))

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})
