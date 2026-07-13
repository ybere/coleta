import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider } from './AuthProvider'
import { LoginPage } from './LoginPage'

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
    const requestOtp = vi.fn().mockResolvedValue({ status: 'accepted' })
    renderLogin(sdkWith(requestOtp, vi.fn()))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))

    await waitFor(() => expect(screen.getByLabelText(/código/i)).toBeInTheDocument())
    expect(requestOtp).toHaveBeenCalledWith(
      expect.objectContaining({ phone: { country_code: '+55', number: '11987654321' } }),
    )
  })

  it('shows the rejection reason instead of pretending it worked', async () => {
    const user = userEvent.setup()
    const requestOtp = vi.fn().mockResolvedValue({ status: 'rejected', reason: 'cooldown' })
    renderLogin(sdkWith(requestOtp, vi.fn()))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/aguarde/i)
    expect(screen.queryByLabelText(/código/i)).not.toBeInTheDocument()
  })

  it('surfaces a wrong code without losing the step', async () => {
    const user = userEvent.setup()
    const requestOtp = vi.fn().mockResolvedValue({ status: 'accepted' })
    const confirmOtp = vi.fn().mockResolvedValue({ status: 'rejected', reason: 'invalid code' })
    renderLogin(sdkWith(requestOtp, confirmOtp))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))
    await user.type(await screen.findByLabelText(/código/i), '000000')
    await user.click(screen.getByRole('button', { name: /entrar/i }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText(/código/i)).toBeInTheDocument()
  })
})
