import { SdkError } from '@coleta/sdk'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import LoginScreen from '../app/login'
import { SdkProvider, SessionProvider } from '../providers/app'

const ID = '01890a5d-ac96-774b-bcce-b302099a8001'
const COMPANY = (name: string, company_id = ID) => ({
  company_id,
  name,
  roles: ['driver'],
  active: true,
})

const sdkWith = (auth: object) =>
  ({ auth, access: {}, tokens: { setSessionToken: jest.fn() } }) as never

const session = () => ({
  status: 'signed-out' as const,
  markSignedIn: jest.fn(),
  markSignedOut: jest.fn(),
})

// RNTL 14: render() and fireEvent are async — each awaits React's concurrent commit before the next
// interaction reads the tree. `screen` is only bound once render resolves.
const renderLogin = async (sdk: never, s = session()) => {
  await render(
    <SdkProvider sdk={sdk}>
      <SessionProvider value={s}>
        <LoginScreen />
      </SessionProvider>
    </SdkProvider>,
  )
  return s
}

describe('LoginScreen', () => {
  it('requests a code for the typed phone', async () => {
    const requestOtp = jest.fn().mockResolvedValue(undefined)
    await renderLogin(sdkWith({ requestOtp }))

    await fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    await fireEvent.press(screen.getByText(/enviar código/i))

    await waitFor(() =>
      expect(requestOtp).toHaveBeenCalledWith(
        expect.objectContaining({ phone: { country_code: '+55', number: '11987654321' } }),
      ),
    )
  })

  it('shows the code field only after the code was sent', async () => {
    const requestOtp = jest.fn().mockResolvedValue(undefined)
    await renderLogin(sdkWith({ requestOtp }))

    expect(screen.queryByPlaceholderText(/código/i)).toBeNull()

    await fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    await fireEvent.press(screen.getByText(/enviar código/i))

    await waitFor(() => expect(screen.getByPlaceholderText(/código/i)).toBeTruthy())
  })

  it('surfaces the cooldown refusal, which now arrives as a thrown 429', async () => {
    const requestOtp = jest.fn().mockRejectedValue(
      new SdkError(429, {
        type: '/errors/cooldown',
        title: 'Cooldown',
        status: 429,
        code: 'cooldown',
      }),
    )
    await renderLogin(sdkWith({ requestOtp }))

    await fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    await fireEvent.press(screen.getByText(/enviar código/i))

    await waitFor(() => expect(screen.getByText(/aguarde/i)).toBeTruthy())
  })

  it('with ONE company: issues the access token and enters', async () => {
    // A session alone reads nothing — every screen is behind requireCompany. Skipping this call
    // would leave the app "signed in" and 100% broken.
    const requestOtp = jest.fn().mockResolvedValue(undefined)
    const confirmOtp = jest.fn().mockResolvedValue({
      session_token: 'opaque',
      companies: [COMPANY('Boa Vista')],
    })
    const issueAccessToken = jest.fn().mockResolvedValue({
      access_token: 'jwt',
      expires_in: 900,
      company_id: ID,
      roles: ['driver'],
    })
    const s = await renderLogin(sdkWith({ requestOtp, confirmOtp, issueAccessToken }))

    await fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    await fireEvent.press(screen.getByText(/enviar código/i))
    await waitFor(() => screen.getByPlaceholderText(/código/i))
    await fireEvent.changeText(screen.getByPlaceholderText(/código/i), '123456')
    await fireEvent.press(screen.getByText(/confirmar/i))

    await waitFor(() =>
      expect(issueAccessToken).toHaveBeenCalledWith(expect.objectContaining({ company_id: ID })),
    )
    expect(s.markSignedIn).toHaveBeenCalled()
  })

  it('with SEVERAL companies: asks which one before entering', async () => {
    const OTHER = '01890a5d-ac96-774b-bcce-b302099a8002'
    const requestOtp = jest.fn().mockResolvedValue(undefined)
    const confirmOtp = jest.fn().mockResolvedValue({
      session_token: 'opaque',
      companies: [COMPANY('Boa Vista'), COMPANY('Rival', OTHER)],
    })
    const issueAccessToken = jest.fn().mockResolvedValue({
      access_token: 'jwt',
      expires_in: 900,
      company_id: OTHER,
      roles: ['driver'],
    })
    const s = await renderLogin(sdkWith({ requestOtp, confirmOtp, issueAccessToken }))

    await fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    await fireEvent.press(screen.getByText(/enviar código/i))
    await waitFor(() => screen.getByPlaceholderText(/código/i))
    await fireEvent.changeText(screen.getByPlaceholderText(/código/i), '123456')
    await fireEvent.press(screen.getByText(/confirmar/i))

    await fireEvent.press(await screen.findByText('Rival'))

    await waitFor(() =>
      expect(issueAccessToken).toHaveBeenCalledWith(expect.objectContaining({ company_id: OTHER })),
    )
    expect(s.markSignedIn).toHaveBeenCalled()
  })

  it('a phone with NO company gets a sentence, not a broken sign-in', async () => {
    const requestOtp = jest.fn().mockResolvedValue(undefined)
    const confirmOtp = jest.fn().mockResolvedValue({ session_token: 'opaque', companies: [] })
    const s = await renderLogin(sdkWith({ requestOtp, confirmOtp }))

    await fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    await fireEvent.press(screen.getByText(/enviar código/i))
    await waitFor(() => screen.getByPlaceholderText(/código/i))
    await fireEvent.changeText(screen.getByPlaceholderText(/código/i), '123456')
    await fireEvent.press(screen.getByText(/confirmar/i))

    await waitFor(() => expect(screen.getByText(/nenhuma empresa/i)).toBeTruthy())
    expect(s.markSignedIn).not.toHaveBeenCalled()
  })
})
