import { useAuth } from './AuthProvider'

/**
 * Zero companies is a LEGITIMATE state, not an error: a user can sign in with a phone that has never been
 * invited anywhere. It gets a sentence, not a blank screen or a crash.
 */
export function CompanyPicker() {
  const { companies, chooseCompany, authError } = useAuth()

  if (companies.length === 0) {
    return (
      <main>
        <h1>Nenhuma empresa</h1>
        <p>
          Você ainda não faz parte de nenhuma empresa. Peça a um administrador para convidar o seu
          telefone.
        </p>
      </main>
    )
  }

  return (
    <main>
      <h1>Escolha a empresa</h1>
      {authError && <p role="alert">{authError}</p>}
      <ul>
        {companies.map((company) => (
          <li key={company.company_id}>
            <button type="button" onClick={() => chooseCompany(company.company_id)}>
              {company.name}
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
