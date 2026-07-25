import { SdkError } from '@coleta/sdk'
import { type FormEvent, useState } from 'react'
import { useSdk } from '../../providers/app'
import { useAuth } from './AuthProvider'

/** The only country this ships in. When a second one arrives it becomes a picker, not a guess. */
const COUNTRY_CODE = '+55'

/**
 * The API's problem CODES, in words a person can act on. They are the very strings the rejections
 * used to carry as `reason`, kept literally through the move to problem+json (ADR-0008).
 */
const MESSAGES: Record<string, string> = {
  cooldown: 'Aguarde um minuto antes de pedir outro código.',
  'hourly-cap': 'Muitas tentativas. Tente novamente em uma hora.',
  expired: 'O código expirou. Peça um novo.',
  consumed: 'Esse código já foi usado. Peça um novo.',
  'too-many-attempts': 'Código bloqueado por excesso de tentativas. Peça um novo.',
  'invalid code': 'Código incorreto.',
}
const humanise = (code: string) => MESSAGES[code] ?? code

/** A refusal is a 4xx now, so it arrives as a throw. Anything else is a genuine failure. */
const messageOf = (caught: unknown) =>
  caught instanceof SdkError && caught.code ? humanise(caught.code) : 'Não foi possível continuar'

export function LoginPage() {
  const sdk = useSdk()
  const { signIn, authError } = useAuth()
  const [step, setStep] = useState<'phone' | 'code'>('phone')
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const phone = { country_code: COUNTRY_CODE, number }

  async function sendCode(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      await sdk.auth.requestOtp({ phone })
      setStep('code')
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const result = await sdk.auth.confirmOtp({ phone, code })
      await signIn(result.companies)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
      {step === 'phone' ? (
        <form
          onSubmit={sendCode}
          className="flex w-full max-w-md flex-col gap-4 rounded-lg bg-surface p-5"
        >
          <h1 className="font-semibold text-2xl">Entrar</h1>
          {/* A local rejection (bad code, cooldown) takes precedence; otherwise explain a boot-time bounce. */}
          {error ? (
            <p role="alert" className="text-danger text-sm">
              {error}
            </p>
          ) : (
            authError && (
              <p role="alert" className="text-danger text-sm">
                {authError}
              </p>
            )
          )}

          <label htmlFor="phone" className="flex flex-col gap-1">
            <span className="text-muted-foreground text-sm">Telefone</span>
            <input
              id="phone"
              inputMode="numeric"
              autoComplete="tel-national"
              value={number}
              onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))}
              className="rounded-sm border border-border px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={busy || number.length < 10}
            className="rounded-sm bg-primary px-4 py-2 font-medium text-surface disabled:opacity-60"
          >
            Enviar código
          </button>
        </form>
      ) : (
        <form
          onSubmit={confirm}
          className="flex w-full max-w-md flex-col gap-4 rounded-lg bg-surface p-5"
        >
          <h1 className="font-semibold text-2xl">Entrar</h1>
          {error ? (
            <p role="alert" className="text-danger text-sm">
              {error}
            </p>
          ) : (
            authError && (
              <p role="alert" className="text-danger text-sm">
                {authError}
              </p>
            )
          )}

          <label htmlFor="code" className="flex flex-col gap-1">
            <span className="text-muted-foreground text-sm">Código</span>
            <input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="rounded-sm border border-border px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="rounded-sm bg-primary px-4 py-2 font-medium text-surface disabled:opacity-60"
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={sendCode}
            disabled={busy}
            className="rounded-sm border border-border px-4 py-2 disabled:opacity-60"
          >
            Reenviar código
          </button>
        </form>
      )}
    </main>
  )
}
