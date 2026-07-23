import type { ReactNode } from 'react'
import { useAuth } from './AuthProvider'
import { CompanyPicker } from './CompanyPicker'
import { LoginPage } from './LoginPage'

/**
 * One gate for the whole app. It is a component and not a router loader because the state it reads is the
 * auth context — and because a session can die mid-session (the refresh fails), at which point every
 * screen must fall back to the login without any of them knowing about auth.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()

  if (status === 'loading')
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <p className="text-muted-foreground text-md">Carregando…</p>
      </main>
    )
  if (status === 'signed-out') return <LoginPage />
  if (status === 'choosing-company') return <CompanyPicker />
  return <>{children}</>
}
