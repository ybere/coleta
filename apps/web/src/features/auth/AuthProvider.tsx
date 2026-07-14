import type { CompanySummary, Role } from '@coleta/contracts'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'

/**
 * The chosen company id persists across reloads. It is NOT a secret — it appears in every screen the
 * admin sees — and ADR-0005 forbids persisting TOKENS, not this. Without it, a multi-company user
 * re-picks a company on every F5.
 */
const COMPANY_STORAGE_KEY = 'coleta:company'

/**
 * The access token lives in RAM and nowhere else, so a reload throws it away — and that is the design,
 * not a bug (ADR-0005). What survives is the httpOnly cookie, which JavaScript cannot see. So on boot we
 * simply ASK the API who we are: if the cookie is still good, `my-companies` answers; if not, it 401s and
 * we are signed out. That single call is the whole silent-refresh.
 */
export type AuthStatus = 'loading' | 'signed-out' | 'choosing-company' | 'signed-in'

interface AuthState {
  status: AuthStatus
  companies: CompanySummary[]
  company?: CompanySummary
  roles: Role[]
  authError: string | null
  signIn: (companies: CompanySummary[]) => Promise<void>
  chooseCompany: (companyId: string) => Promise<void>
  signOut: () => Promise<void>
}

/**
 * A failed mint is silent otherwise: the picker just stays put or the user is bounced to login with no
 * word of why. One short sentence, shown wherever the failure lands (picker or login), is the whole fix.
 */
const SIGN_IN_ERROR = 'Não foi possível entrar na empresa. Tente novamente.'

const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const sdk = useSdk()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [companies, setCompanies] = useState<CompanySummary[]>([])
  const [company, setCompany] = useState<CompanySummary>()
  const [authError, setAuthError] = useState<string | null>(null)

  const chooseCompany = useCallback(
    async (companyId: string) => {
      // A fresh attempt owns the message: clear any prior failure before we know this one's outcome.
      setAuthError(null)
      // issueAccessToken THROWS SdkError on 401/500/network (only the HTTP-200 domain rejection
      // resolves). Either way the pick did not complete: stay on the picker, leave company state as is.
      let result: Awaited<ReturnType<typeof sdk.auth.issueAccessToken>>
      try {
        result = await sdk.auth.issueAccessToken({ id: uuidv7(), company_id: companyId })
      } catch {
        setAuthError(SIGN_IN_ERROR)
        setStatus('choosing-company')
        return
      }
      if (!('access_token' in result)) {
        setAuthError(SIGN_IN_ERROR)
        setStatus('choosing-company')
        return
      }
      localStorage.setItem(COMPANY_STORAGE_KEY, companyId)
      // Cached queries belong to the PREVIOUS company. Serving them under the new one would silently
      // show another tenant's data until the refetch lands.
      queryClient.clear()
      setCompany(companies.find((c) => c.company_id === companyId))
      setStatus('signed-in')
    },
    [sdk, companies, queryClient],
  )

  /**
   * After confirm-otp or the boot refresh. One company is chosen for the user; a remembered one is
   * chosen again; zero or several-without-memory need a decision.
   */
  const signIn = useCallback(
    async (list: CompanySummary[]) => {
      // A fresh attempt owns the message: clear any prior failure before we know this one's outcome.
      setAuthError(null)
      setCompanies(list)
      const remembered = localStorage.getItem(COMPANY_STORAGE_KEY)
      const target = list.length === 1 ? list[0] : list.find((c) => c.company_id === remembered)
      if (!target) {
        setStatus('choosing-company')
        return
      }
      // A THROW here (dead/revoked cookie, 500, network) must NOT leave the boot effect hanging on
      // 'loading' forever — a failed silent-refresh lands on the login screen, like any signed-out user.
      let result: Awaited<ReturnType<typeof sdk.auth.issueAccessToken>>
      try {
        result = await sdk.auth.issueAccessToken({
          id: uuidv7(),
          company_id: target.company_id,
        })
      } catch {
        // The bounce to login is otherwise unexplained: carry a reason so the login screen can show it.
        setAuthError(SIGN_IN_ERROR)
        setStatus('signed-out')
        return
      }
      if (!('access_token' in result)) {
        setStatus('choosing-company')
        return
      }
      localStorage.setItem(COMPANY_STORAGE_KEY, target.company_id)
      setCompany(target)
      setStatus('signed-in')
    },
    [sdk],
  )

  const signOut = useCallback(async () => {
    // finally, not then: the server call is best-effort (network down, session already revoked by
    // another tab) — locally, the user who asked to leave ALWAYS leaves.
    try {
      await sdk.auth.endSession({ id: uuidv7(), scope: 'current' })
    } finally {
      localStorage.removeItem(COMPANY_STORAGE_KEY)
      queryClient.clear()
      setCompanies([])
      setCompany(undefined)
      setStatus('signed-out')
    }
  }, [sdk, queryClient])

  useEffect(() => {
    let cancelled = false
    sdk.auth
      .myCompanies()
      .then(({ companies: list }) => {
        if (cancelled) return
        void signIn(list)
      })
      .catch(() => {
        if (!cancelled) setStatus('signed-out')
      })
    return () => {
      cancelled = true
    }
  }, [sdk, signIn])

  useEffect(() => {
    // Fired by the http layer when a refresh is REFUSED (see SdkConfig.onSessionDead): the session
    // died mid-use, and every screen must fall back to the login without knowing about auth.
    const onDead = () => {
      queryClient.clear()
      setCompanies([])
      setCompany(undefined)
      setStatus('signed-out')
    }
    window.addEventListener('coleta:session-dead', onDead)
    return () => window.removeEventListener('coleta:session-dead', onDead)
  }, [queryClient])

  const value: AuthState = {
    status,
    companies,
    company,
    roles: company?.roles ?? [],
    authError,
    signIn,
    chooseCompany,
    signOut,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
