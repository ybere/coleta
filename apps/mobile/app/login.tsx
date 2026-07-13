import type { CompanySummary } from '@coleta/contracts'
import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { uuidv7 } from '../lib/ids'
import { clientHints } from '../lib/tokenStore'
import { useSdk, useSession } from '../providers/app'

const COUNTRY_CODE = '+55'

const MESSAGES: Record<string, string> = {
  cooldown: 'Aguarde um minuto antes de pedir outro código.',
  'hourly-cap': 'Muitas tentativas. Tente novamente em uma hora.',
  expired: 'O código expirou. Peça um novo.',
  consumed: 'Esse código já foi usado. Peça um novo.',
  'too-many-attempts': 'Código bloqueado. Peça um novo.',
  'invalid code': 'Código incorreto.',
  messaging_unavailable: 'Envio de código indisponível no momento.',
}

export default function LoginScreen() {
  const sdk = useSdk()
  const { markSignedIn } = useSession()
  const [step, setStep] = useState<'phone' | 'code' | 'company'>('phone')
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [companies, setCompanies] = useState<CompanySummary[]>([])
  const [error, setError] = useState<string>()

  const phone = { country_code: COUNTRY_CODE, number }
  const say = (reason: string) => setError(MESSAGES[reason] ?? reason)

  async function sendCode() {
    setError(undefined)
    const result = await sdk.auth.requestOtp({ id: uuidv7(), phone })
    if (result.status === 'rejected') return say(result.reason)
    setStep('code')
  }

  /** issueAccessToken stores the token AND the company; the secure store persists the pair. */
  async function enter(companyId: string) {
    setError(undefined)
    const result = await sdk.auth.issueAccessToken({ id: uuidv7(), company_id: companyId })
    if (!('access_token' in result)) return say(result.reason)
    markSignedIn()
  }

  async function confirm() {
    setError(undefined)
    const result = await sdk.auth.confirmOtp({
      id: uuidv7(),
      phone,
      code,
      client_hints: clientHints(),
    })
    if ('status' in result && result.status === 'rejected') return say(result.reason)
    if (!('companies' in result)) return
    // The session is open, but every screen is behind requireCompany: WITHOUT an access token the
    // app would be signed in and 100% broken. The company is chosen (or auto-chosen) before entering.
    if (result.companies.length === 0) {
      return setError(
        'Você ainda não faz parte de nenhuma empresa. Peça a um administrador para convidar o seu telefone.',
      )
    }
    // noUncheckedIndexedAccess: length === 1 guarantees index 0, but only the guard proves it to TS.
    const [onlyCompany] = result.companies
    if (onlyCompany && result.companies.length === 1) return enter(onlyCompany.company_id)
    setCompanies(result.companies)
    setStep('company')
  }

  return (
    <View className="flex-1 justify-center gap-4 bg-background px-6">
      <Text className="text-2xl font-bold text-foreground">Entrar</Text>
      {error ? <Text className="text-danger">{error}</Text> : null}

      {step === 'phone' && (
        <>
          <TextInput
            placeholder="Telefone"
            keyboardType="number-pad"
            value={number}
            onChangeText={(text) => setNumber(text.replace(/\D/g, ''))}
            className="h-tap rounded-lg border border-border px-4 text-lg"
          />
          <Pressable
            onPress={sendCode}
            className="h-tap items-center justify-center rounded-full bg-primary"
          >
            <Text className="text-lg font-semibold text-white">Enviar código</Text>
          </Pressable>
        </>
      )}

      {step === 'code' && (
        <>
          <TextInput
            placeholder="Código"
            keyboardType="number-pad"
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
            className="h-tap rounded-lg border border-border px-4 text-2xl tracking-widest"
          />
          <Pressable
            onPress={confirm}
            className="h-tap items-center justify-center rounded-full bg-primary"
          >
            <Text className="text-lg font-semibold text-white">Confirmar</Text>
          </Pressable>
        </>
      )}

      {step === 'company' && (
        <>
          <Text className="text-lg text-foreground">Escolha a empresa</Text>
          {companies.map((company) => (
            <Pressable
              key={company.company_id}
              onPress={() => enter(company.company_id)}
              className="h-tap items-center justify-center rounded-lg border border-border"
            >
              <Text className="text-lg text-foreground">{company.name}</Text>
            </Pressable>
          ))}
        </>
      )}
    </View>
  )
}
