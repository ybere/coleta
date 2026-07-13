import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider, useAuth } from './AuthProvider'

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
      // my-companies is an AUTH method: session-authenticated, mounted under /v1/auth.
      myCompanies: vi.fn().mockResolvedValue({ companies: [] }),
      issueAccessToken: vi.fn(),
      endSession: vi.fn().mockResolvedValue({ status: 'accepted' }),
      ...(over.auth as object),
    },
    access: {},
  }) as never

function Probe() {
  const { status, companies } = useAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="count">{companies.length}</span>
    </div>
  )
}

const renderWith = (sdk: never) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SdkProvider sdk={sdk}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </SdkProvider>
    </QueryClientProvider>,
  )

describe('AuthProvider', () => {
  beforeEach(() => localStorage.clear())

  it('silently refreshes on boot: the cookie survives a reload even though the access token does not', async () => {
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({
          companies: [{ company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true }],
        }),
        issueAccessToken: vi.fn().mockResolvedValue({
          access_token: 'fresh',
          expires_in: 900,
          company_id: COMPANY,
          roles: ['admin'],
        }),
      },
    })

    renderWith(sdk)

    // One company: it is picked automatically. Emission is still explicit — the SDK calls the endpoint.
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))
  })

  it('is signed-out when the session cookie is gone', async () => {
    const sdk = fakeSdk({
      auth: { myCompanies: vi.fn().mockRejectedValue({ status: 401 }) },
    })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
  })

  it('asks which company when the user belongs to more than one', async () => {
    const sdk = fakeSdk({
      auth: { myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }) },
    })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('choosing-company'))
    expect(screen.getByTestId('count')).toHaveTextContent('2')
  })

  it('returns straight to the LAST chosen company on reload — no re-picking on every F5', async () => {
    // The company id is not a secret (it is in every URL the admin sees); ADR-0005 forbids persisting
    // TOKENS, not this. Without it, a multi-company user re-picks on every reload.
    localStorage.setItem('coleta:company', OTHER)
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }),
        issueAccessToken: vi.fn().mockResolvedValue({
          access_token: 'fresh',
          expires_in: 900,
          company_id: OTHER,
          roles: ['driver'],
        }),
      },
    })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))
  })

  it('a user with NO membership is signed-in-nowhere, not crashed', async () => {
    const sdk = fakeSdk()

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('choosing-company'))
    expect(screen.getByTestId('count')).toHaveTextContent('0')
  })

  it('falls back to signed-out when the session dies mid-use', async () => {
    // The http layer fires this when a refresh is refused. Without it, a session that dies with the
    // page open leaves the UI "signed in" over queries that all fail.
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({
          companies: [{ company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true }],
        }),
        issueAccessToken: vi.fn().mockResolvedValue({
          access_token: 'fresh',
          expires_in: 900,
          company_id: COMPANY,
          roles: ['admin'],
        }),
      },
    })

    renderWith(sdk)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))

    window.dispatchEvent(new Event('coleta:session-dead'))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
  })
})
