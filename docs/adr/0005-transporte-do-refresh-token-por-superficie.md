# Refresh token: cookie httpOnly na web, SecureStore no app

O servidor **aceita o refresh token por dois transportes**, e cada superfície usa o que a defende:

| Superfície | Transporte | Por quê |
| --- | --- | --- |
| **Admin Web** | Cookie `HttpOnly; Secure; SameSite=Strict; Path=/v1/auth` | `httpOnly` defende de **XSS**, que é um ataque de browser. O JavaScript nunca vê o token. |
| **App** | `expo-secure-store` + header `Authorization` | No React Native não há XSS, então `httpOnly` não protegeria de nada. O SecureStore usa Keychain/Keystore — respaldado por hardware. |

**O `Path=/v1/auth` tem uma consequência dura: todo endpoint autenticado pela sessão PRECISA viver sob
`/v1/auth`** (inclusive `my-companies`). O browser não envia o cookie para nenhum outro mount point, e
os testes não denunciam a violação — `app.inject` ignora o Path do cookie. A regra é o mount point.

**O access token nunca é persistido.** Vive só em RAM. No reload da página ele some, e a Admin Web se
recupera sozinha chamando `auth/issue-access-token` — o cookie vai junto, automaticamente. É o padrão
*silent refresh*.

Aceitar os dois transportes custa uma linha na resolução do token; o resto do servidor não sabe de
onde ele veio:

```ts
const token = req.cookies.coleta_session ?? bearerFrom(req.headers.authorization)
```

## Considerações

- **Cookie no app foi considerado e rejeitado.** Ele traria "um caminho só no servidor" — um benefício
  quase nulo, dada a linha acima. E custaria: sem Keychain/Keystore (o cookie jar do RN vive no
  sandbox do app, não em armazenamento respaldado por hardware — a diferença aparece num aparelho
  perdido ou com root, e o alvo é um refresh token de 90 dias); um jar **opaco ao JS**, que impede o
  app de sequer perguntar "tenho sessão?" sem rede — problema direto para o offline-first que vem
  depois; e o histórico do RN de perder cookies entre restarts no iOS, o que significaria motorista
  deslogado no meio da rota.

- **`localStorage` na web também foi rejeitado — para TOKENS.** É legível por qualquer XSS, e
  guardaria um token de 90 dias. A proibição não alcança o `company_id` escolhido: ele não é segredo
  (aparece em toda tela do admin) e persisti-lo é o que evita re-escolher a empresa a cada reload.
  No app, o par sessão + `company_id` persiste junto no SecureStore — a sessão sem a empresa não
  emite access token (`issue-access-token` exige a empresa) e um cold start ficaria quebrado.

## Consequências

- **CORS muda para `credentials: true`.** Cookie cross-origin exige isso no servidor e
  `credentials: 'include'` no fetch. Com credenciais, `*` é proibido pelo próprio browser — a
  allowlist explícita de origens, que já existe, torna-se obrigatória.

- **Dois testes existentes passam a afirmar o contrário do que afirmam hoje:**
  `apps/api/test/cors.test.ts` (hoje `credentials: false`) e `packages/sdk/test/http.test.ts` (hoje
  afirma que o SDK não envia cookies).

- **CSRF entra no modelo de ameaça**, porque o browser envia o cookie automaticamente. A defesa é
  dupla: `SameSite=Strict`, e o fato de que todo request do SDK é `application/json` — o que força um
  preflight, barrado pela allowlist de CORS.

  **Isso só se sustenta sob uma regra explícita:** a API **não pode aceitar
  `application/x-www-form-urlencoded`, `multipart/form-data` nem `text/plain`** nos endpoints
  autenticados por cookie. Esses content-types são "simples", **não disparam preflight**, e um
  `<form>` cross-site postaria sem que o CORS fosse jamais consultado. É uma regra de segurança, não
  um acidente de configuração — e tem teste.

- O SDK deixa de receber um token fixo na construção e passa a receber um **`TokenStore`**. A camada
  HTTP ganha refresh transparente (num `401`, renova e repete o request uma vez). O `TokenStore` é a
  única coisa que difere entre as superfícies — e é onde a diferença fica isolada.
