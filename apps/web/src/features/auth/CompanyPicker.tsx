import { useAuth } from './AuthProvider'

/**
 * Zero companies is a LEGITIMATE state, not an error: a user can sign in with a phone that has never been
 * invited anywhere. It gets a sentence, not a blank screen or a crash.
 */
export function CompanyPicker() {
  const { companies, chooseCompany, authError } = useAuth()

  if (companies.length === 0) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
        <div className="flex w-full max-w-md flex-col gap-3 rounded-lg bg-surface p-5">
          <h1 className="font-semibold text-2xl">Nenhuma empresa</h1>
          <p className="text-muted-foreground text-md">
            Você ainda não faz parte de nenhuma empresa. Peça a um administrador para convidar o seu
            telefone.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-lg bg-surface p-5">
        <h1 className="font-semibold text-2xl">Escolha a empresa</h1>
        {authError && (
          <p role="alert" className="text-danger text-sm">
            {authError}
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {companies.map((company) => (
            <li key={company.company_id}>
              <button
                type="button"
                onClick={() => chooseCompany(company.company_id)}
                className="w-full rounded-sm border border-border px-4 py-3 text-left font-medium"
              >
                {company.name}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}
