import type { CompanySummary } from '@coleta/contracts'
import type { Sdk } from '@coleta/sdk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, renderHook } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../src/features/auth/AuthProvider'
import { SdkProvider } from '../src/providers/app'

export type PartialSdk = {
  catalog?: Partial<Sdk['catalog']>
  access?: Partial<Sdk['access']>
  auth?: Partial<Sdk['auth']>
  routes?: Partial<Sdk['routes']>
  collection?: Partial<Sdk['collection']>
}

export type RenderOptions = {
  initialEntries?: string[]
  /**
   * The SDK the tree will see. It arrives by context, so a test supplies a fake client instead of mocking
   * the module, and only the methods it actually exercises need to exist — the default below fills in the
   * two calls the AuthProvider makes on boot.
   */
  sdk?: PartialSdk
}

/** One company, chosen automatically on boot so the tree lands in `signed-in`. */
const COMPANY: CompanySummary = {
  company_id: '01890a5d-ac96-774b-bcce-b3020990c001',
  name: 'Fazenda Teste',
  roles: ['admin'],
  active: true,
}

/**
 * The default fake answers `my-companies` and `issue-access-token` — the two calls AuthProvider fires on
 * boot. Without them the provider rejects and pollutes the output, so a feature test that only cares about
 * its own namespace still boots the provider cleanly.
 */
function defaultAuth(): Partial<Sdk['auth']> {
  return {
    myCompanies: async () => ({ companies: [COMPANY] }),
    issueAccessToken: async () => ({
      access_token: 'test-token',
      expires_in: 900,
      company_id: COMPANY.company_id,
      roles: COMPANY.roles,
    }),
  } as Partial<Sdk['auth']>
}

/** Merge the test's partial SDK over the default fake, namespace by namespace. */
function mergeSdk(override: PartialSdk): Sdk {
  return {
    ...override,
    auth: { ...defaultAuth(), ...override.auth },
    access: { ...override.access },
    catalog: { ...override.catalog },
    routes: { ...override.routes },
    collection: { ...override.collection },
  } as Sdk
}

/**
 * A fresh QueryClient, an injected SDK, the AuthProvider and an in-memory router — the tree every web
 * screen boots under. Built as a component so a hook can be exercised under the same providers a screen
 * gets, without a screen standing in for it.
 */
function providers(options: RenderOptions) {
  const { initialEntries = ['/'], sdk = {} } = options
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return function Providers({ children }: { children: ReactNode }) {
    return (
      <SdkProvider sdk={mergeSdk(sdk)}>
        <QueryClientProvider client={client}>
          <AuthProvider>
            <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
          </AuthProvider>
        </QueryClientProvider>
      </SdkProvider>
    )
  }
}

/** Render a UI tree wrapped in a fresh QueryClient, an injected SDK, the AuthProvider and an in-memory router. */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  return render(ui, { wrapper: providers(options) })
}

/** The same tree, for a hook that no screen exercises yet — the data seam tested on its own terms. */
export function renderHookWithProviders<TResult>(hook: () => TResult, options: RenderOptions = {}) {
  return renderHook(hook, { wrapper: providers(options) })
}
