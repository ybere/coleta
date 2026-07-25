import { SdkError } from '@coleta/sdk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider } from './AuthProvider'
import { LoginPage } from './LoginPage'
import { RequireAuth } from './RequireAuth'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'

const sdkWith = (requestOtp: unknown, confirmOtp: unknown) =>
  ({
    tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn() },
    auth: {
      requestOtp,
      confirmOtp,
      issueAccessToken: vi.fn(),
      myCompanies: vi.fn().mockRejectedValue({ status: 401 }),
    },
    access: {},
  }) as never

const renderLogin = (sdk: never) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SdkProvider sdk={sdk}>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </SdkProvider>
    </QueryClientProvider>,
  )

describe('LoginPage', () => {
  it('asks for the phone first, then the code', async () => {
    const user = userEvent.setup()
    const requestOtp = vi.fn().mockResolvedValue(undefined)
    renderLogin(sdkWith(requestOtp, vi.fn()))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))

    await waitFor(() => expect(screen.getByLabelText(/código/i)).toBeInTheDocument())
    expect(requestOtp).toHaveBeenCalledWith(
      expect.objectContaining({ phone: { country_code: '+55', number: '11987654321' } }),
    )
  })

  it('shows the refusal message instead of pretending it worked', async () => {
    const user = userEvent.setup()
    const requestOtp = vi.fn().mockRejectedValue(
      new SdkError(429, {
        type: '/errors/cooldown',
        title: 'Cooldown',
        status: 429,
        code: 'cooldown',
      }),
    )
    renderLogin(sdkWith(requestOtp, vi.fn()))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/aguarde/i)
    expect(screen.queryByLabelText(/código/i)).not.toBeInTheDocument()
  })

  it('surfaces a wrong code without losing the step', async () => {
    const user = userEvent.setup()
    const requestOtp = vi.fn().mockResolvedValue(undefined)
    const confirmOtp = vi.fn().mockRejectedValue(
      new SdkError(401, {
        type: '/errors/invalid-code',
        title: 'Invalid code',
        status: 401,
        code: 'invalid code',
      }),
    )
    renderLogin(sdkWith(requestOtp, confirmOtp))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))
    await user.type(await screen.findByLabelText(/código/i), '000000')
    await user.click(screen.getByRole('button', { name: /entrar/i }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText(/código/i)).toBeInTheDocument()
  })

  it('explains the bounce to login when the boot refresh throws', async () => {
    // my-companies answers (cookie good), but the mint THROWS: signIn lands on signed-out. RequireAuth
    // routes to the login, which must explain WHY the user was bounced instead of showing a bare form.
    const sdk = {
      tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn() },
      auth: {
        requestOtp: vi.fn(),
        confirmOtp: vi.fn(),
        issueAccessToken: vi
          .fn()
          .mockRejectedValue(Object.assign(new Error('boom'), { status: 500 })),
        myCompanies: vi.fn().mockResolvedValue({
          companies: [{ company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true }],
        }),
      },
      access: {},
    } as never

    render(
      <QueryClientProvider client={new QueryClient()}>
        <SdkProvider sdk={sdk}>
          <AuthProvider>
            <RequireAuth>
              <div>signed in</div>
            </RequireAuth>
          </AuthProvider>
        </SdkProvider>
      </QueryClientProvider>,
    )

    // Bounced to the login form...
    expect(await screen.findByLabelText(/telefone/i)).toBeInTheDocument()
    // ...with an explanation, not silence.
    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi possível entrar/i)
  })
})
