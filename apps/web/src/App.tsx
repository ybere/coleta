import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Link, useRoutes } from 'react-router-dom'
import { queryClient } from './lib/queryClient'
import { appRoutes } from './router'

function Shell() {
  const element = useRoutes(appRoutes)
  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav className="flex gap-4 border-border border-b bg-surface px-4 py-3">
        <Link to="/producers" className="font-medium text-primary">
          Produtores
        </Link>
        <Link to="/localities" className="font-medium text-primary">
          Localidades
        </Link>
      </nav>
      <main className="p-4">{element}</main>
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Shell />
      </BrowserRouter>
    </QueryClientProvider>
  )
}
