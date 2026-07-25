import type { CompanySummary } from '@coleta/contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider, useAuth } from './AuthProvider'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const OTHER = '01890a5d-ac96-774b-bcce-b302099a8002'

const TWO_COMPANIES = [
  { company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true },
  { company_id: OTHER, name: 'Rival', roles: ['driver'], active: true },
]

const ONE_COMPANY: CompanySummary[] = [
  { company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true },
]

const PENDING_LOGOUT_KEY = 'coleta:pending-logout'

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

function ChooseProbe({ companyId }: { companyId: string }) {
  const { status, chooseCompany } = useAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <button type="button" data-testid="choose" onClick={() => void chooseCompany(companyId)}>
        choose
      </button>
    </div>
  )
}

/**
 * Surfaces status, any authError (as an alert — mirroring how LoginPage renders it) and both actions,
 * so a test can drive chooseCompany/signOut and observe the fallout the login screen would show.
 */
function SignOutProbe({ companyId }: { companyId: string }) {
  const { status, authError, chooseCompany, signOut } = useAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      {authError && <p role="alert">{authError}</p>}
      <button type="button" data-testid="choose" onClick={() => void chooseCompany(companyId)}>
        choose
      </button>
      <button type="button" data-testid="signout" onClick={() => void signOut()}>
        signout
      </button>
    </div>
  )
}

const renderProbe = (sdk: never, probe: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SdkProvider sdk={sdk}>
        <AuthProvider>{probe}</AuthProvider>
      </SdkProvider>
    </QueryClientProvider>,
  )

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

  it('boot: a REJECTED issue-access-token lands on the login screen, not a forever spinner', async () => {
    // my-companies answers (cookie good), but the mint THROWS (dead/revoked session, 500, network).
    // Without a catch, the boot effect swallows the rejection and status stays 'loading' forever.
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({
          companies: [{ company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true }],
        }),
        issueAccessToken: vi
          .fn()
          .mockRejectedValue(Object.assign(new Error('boom'), { status: 500 })),
      },
    })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
  })

  it('chooseCompany: a REJECTED mint keeps the picker rendered (status stays choosing-company)', async () => {
    // Two companies with no remembered pick → the gate stops at choosing-company. Choosing one whose
    // mint throws must not crash or advance: the picker stays up so the user can retry.
    const issueAccessToken = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }))
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }),
        issueAccessToken,
      },
    })

    render(
      <QueryClientProvider client={new QueryClient()}>
        <SdkProvider sdk={sdk}>
          <AuthProvider>
            <ChooseProbe companyId={COMPANY} />
          </AuthProvider>
        </SdkProvider>
      </QueryClientProvider>,
    )

    const user = userEvent.setup()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('choosing-company'))
    await user.click(screen.getByTestId('choose'))
    // The mint rejected; the picker is still up.
    await waitFor(() => expect(issueAccessToken).toHaveBeenCalled())
    expect(screen.getByTestId('status')).toHaveTextContent('choosing-company')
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

  it('signOut with the wire down clears local state AND latches a pending logout', async () => {
    // The server session + httpOnly cookie survive an endSession that never reaches the server. Local
    // state must still clear (the user asked to leave), and a latch must record that revocation is owed.
    localStorage.setItem('coleta:company', COMPANY)
    const endSession = vi.fn().mockRejectedValue(new Error('offline'))
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({ companies: ONE_COMPANY }),
        issueAccessToken: vi.fn().mockResolvedValue({
          access_token: 'fresh',
          expires_in: 900,
          company_id: COMPANY,
          roles: ['admin'],
        }),
        endSession,
      },
    })

    const user = userEvent.setup()
    renderProbe(sdk, <SignOutProbe companyId={COMPANY} />)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))

    await user.click(screen.getByTestId('signout'))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
    expect(localStorage.getItem(PENDING_LOGOUT_KEY)).toBe('1')
    expect(localStorage.getItem('coleta:company')).toBeNull()
  })

  it('boot with a pending-logout latch re-revokes and stays out, without silent-refreshing', async () => {
    // A prior signOut could not reach the server. On the next boot the latch forces a best-effort
    // re-revoke (the cookie rides along) and blocks the silent refresh — a bounced-out user stays out.
    localStorage.setItem(PENDING_LOGOUT_KEY, '1')
    localStorage.setItem('coleta:company', COMPANY)
    const endSession = vi.fn().mockResolvedValue({ status: 'accepted' })
    const myCompanies = vi.fn().mockResolvedValue({ companies: ONE_COMPANY })
    const issueAccessToken = vi.fn()
    const sdk = fakeSdk({ auth: { myCompanies, issueAccessToken, endSession } })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
    expect(endSession).toHaveBeenCalled()
    expect(myCompanies).not.toHaveBeenCalled()
    expect(issueAccessToken).not.toHaveBeenCalled()
    // The server confirmed the revocation: the latch is cleared so the next boot refreshes normally.
    await waitFor(() => expect(localStorage.getItem(PENDING_LOGOUT_KEY)).toBeNull())
  })

  it('boot with a latch that still cannot reach the server stays out and keeps the latch', async () => {
    localStorage.setItem(PENDING_LOGOUT_KEY, '1')
    const endSession = vi.fn().mockRejectedValue(new Error('still offline'))
    const myCompanies = vi.fn()
    const sdk = fakeSdk({ auth: { myCompanies, endSession } })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
    expect(endSession).toHaveBeenCalled()
    expect(myCompanies).not.toHaveBeenCalled()
    // Still unreachable: the latch survives so the next boot retries the revocation again.
    expect(localStorage.getItem(PENDING_LOGOUT_KEY)).toBe('1')
  })

  it('a successful sign-in clears the pending-logout latch — the NEW session must survive the next boot', async () => {
    // Lifecycle hole: offline signOut latches → network returns → the user re-authenticates in the SPA
    // (no reload). The mint creates a NEW legitimate session+cookie; a surviving latch would make the
    // NEXT boot's guard revoke that fresh session and bounce the user back to login. A successful mint
    // is proof the user wants IN, so it clears the latch.
    localStorage.setItem(PENDING_LOGOUT_KEY, '1')
    const sdk = fakeSdk({
      auth: {
        issueAccessToken: vi.fn().mockResolvedValue({
          access_token: 'fresh',
          expires_in: 900,
          company_id: COMPANY,
          roles: ['admin'],
        }),
        // The boot guard's retry still fails: the latch survives INTO the re-authentication.
        endSession: vi.fn().mockRejectedValue(new Error('offline')),
      },
    })

    function SignInProbe() {
      const { status, signIn } = useAuth()
      return (
        <div>
          <span data-testid="status">{status}</span>
          <button type="button" data-testid="signin" onClick={() => void signIn(ONE_COMPANY)}>
            signin
          </button>
        </div>
      )
    }

    const user = userEvent.setup()
    renderProbe(sdk, <SignInProbe />)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
    expect(localStorage.getItem(PENDING_LOGOUT_KEY)).toBe('1')

    // Re-authenticate as LoginPage does after confirm-otp: signIn with the fresh company list.
    await user.click(screen.getByTestId('signin'))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))
    expect(localStorage.getItem(PENDING_LOGOUT_KEY)).toBeNull()
  })

  it('chooseCompany also clears the pending-logout latch on a successful mint', async () => {
    // Same hole through the picker path: a multi-company user who re-authenticates lands on
    // choosing-company, and it is chooseCompany — not signIn — that performs the mint.
    localStorage.setItem(PENDING_LOGOUT_KEY, '1')
    const sdk = fakeSdk({
      auth: {
        issueAccessToken: vi.fn().mockResolvedValue({
          access_token: 'fresh',
          expires_in: 900,
          company_id: COMPANY,
          roles: ['admin'],
        }),
        endSession: vi.fn().mockRejectedValue(new Error('offline')),
      },
    })

    const user = userEvent.setup()
    renderProbe(sdk, <SignOutProbe companyId={COMPANY} />)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
    expect(localStorage.getItem(PENDING_LOGOUT_KEY)).toBe('1')

    await user.click(screen.getByTestId('choose'))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))
    expect(localStorage.getItem(PENDING_LOGOUT_KEY)).toBeNull()
  })

  it('signOut clears a stale authError so no alert lingers on the login screen', async () => {
    // A failed chooseCompany leaves an authError; a clean signOut must wipe it, or "Não foi possível
    // entrar…" haunts the login screen after the user has already left.
    const issueAccessToken = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }))
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }),
        issueAccessToken,
        endSession: vi.fn().mockResolvedValue({ status: 'accepted' }),
      },
    })

    const user = userEvent.setup()
    renderProbe(sdk, <SignOutProbe companyId={COMPANY} />)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('choosing-company'))

    await user.click(screen.getByTestId('choose'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await user.click(screen.getByTestId('signout'))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
