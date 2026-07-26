import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Link, useRoutes } from 'react-router-dom'
import type { AppConfig } from './config'
import { AuthProvider, useAuth } from './features/auth/AuthProvider'
import { RequireAuth } from './features/auth/RequireAuth'
import { queryClient } from './lib/queryClient'
import { AppProviders } from './providers/app'
import { appRoutes } from './router'

function Shell() {
  const element = useRoutes(appRoutes)
  const { company, signOut } = useAuth()
  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav className="flex gap-4 border-border border-b bg-surface px-4 py-3">
        <Link to="/producers" className="font-medium text-primary">
          Produtores
        </Link>
        <Link to="/localities" className="font-medium text-primary">
          Localidades
        </Link>
        <Link to="/routes" className="font-medium text-primary">
          Rotas
        </Link>
        <Link to="/collection" className="font-medium text-primary">
          Coletas
        </Link>
        <Link to="/pendencias/conflitos" className="font-medium text-primary">
          Pendências
        </Link>
        <Link to="/team" className="font-medium text-primary">
          Equipe
        </Link>
        <Link to="/profile" className="ml-auto font-medium text-primary">
          Perfil
        </Link>
        <span>{company?.name}</span>
        <button type="button" onClick={signOut}>
          Sair
        </button>
      </nav>
      <main className="p-4">{element}</main>
    </div>
  )
}

/** The config is a prop: App never parses the environment, so it can be mounted with any configuration. */
export function App({ config }: { config: AppConfig }) {
  return (
    <AppProviders config={config}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <RequireAuth>
              <Shell />
            </RequireAuth>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </AppProviders>
  )
}
