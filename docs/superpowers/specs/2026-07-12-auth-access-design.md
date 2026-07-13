# Fatia 1 — Autenticação & Acesso (`auth` + `access`)

- **Data:** 2026-07-12
- **Status:** aprovado (design), pendente de plano de implementação
- **Domínios:** `auth` (Autenticação & Identidade), `access` (Acesso & Vínculos / Tenancy)
- **Contratos de origem:**
  [`prototype/ref/arquitetura/contratos/autenticacao.md`](../../../prototype/ref/arquitetura/contratos/autenticacao.md),
  [`prototype/ref/arquitetura/contratos/acesso-convites.md`](../../../prototype/ref/arquitetura/contratos/acesso-convites.md)

---

## 1. Por que esta fatia, e por que agora

Hoje o repositório tem **uma** fatia vertical (`catalog`), completa de ponta a ponta. A autenticação é
um `dev-auth`: um plugin Fastify que injeta um `company_id` fixo em toda requisição. O SDK envia
`Authorization: Bearer` e a API **nunca lê**. Papéis são injetados e **nunca verificados**. Por isso
`start()` recusa-se a subir em produção (`apps/api/src/server.ts:63`) — por construção, esta API não
tem modo de produção.

Todas as fatias seguintes dependem de identidade real: o snapshot da coleta congela **um motorista**;
o `origem` de um evento é carimbado pelo **papel de quem manda o comando**; `routes` referencia
motorista titular e substituto. Nada disso existe.

**Critério de sucesso da fatia, em uma linha:** o `throw` do `server.ts:63` é removido, e a API sobe em
produção porque passou a ter uma estratégia de autenticação de verdade. (Em produção a **mensageria**
fica desativada até a fatia do provedor — a API sobe e serve, mas `request-otp` responde
`rejected('messaging_unavailable')`; o stub que loga códigos OTP não existe lá, por construção.
Ver §5 e ADR-0006.)

### Escopo

| Dentro | Fora |
| --- | --- |
| `auth` — 5 endpoints (login, sessão, token, perfil) | Provedor real de WhatsApp/SMS |
| `access` — 7 endpoints (convites, papéis, equipe) | Console de super admin |
| Admin Web: telas 30, 18, 19, 20 + seletor de empresa | Telas 14/15/16 (conta, meus dados, convite) |
| App: tela 01 (login) apenas | Offline/`sync` no app |
| Mensageria como **porta**, com stub de dev | Tabela de entregas, webhook de status |
| Seed de bootstrap (empresa + 1º admin) | Geo-IP resolvido (só o IP é gravado) |
| A **função** de conversão convite → membership | Os 8 endpoints sem consumidor nesta fatia (§6) |

**Sobre o tamanho:** ainda é uma fatia grande — 12 endpoints, 6 tabelas, duas superfícies. O plano de
implementação deve quebrá-la em **estágios** (API → SDK → Web → App), não em specs separadas: o
modelo de identidade não faz sentido meio construído.

### Roadmap em que ela se encaixa

1. **`auth` + `access`** ← esta fatia. Destrava produção; pré-requisito de tudo.
2. **`routes`** — fecha as duas costuras já abertas no código
   (`service.ts:28` `hasRoutesReferencing()` hardcoded `false`; o filtro `unlinked` que
   `queries.ts:46` aceita e **ignora**). Produz o *roster* que a coleta congela.
3. **`collection`** — o coração. Só existe sobre 1 e 2.
4. Depois: `quality`, `sync`/offline, `tracking`, `media`, `notifications`, provedor de Mensageria.

---

## 2. Modelo de dados

Seis tabelas novas. Nomes de colunas em inglês, como todo o código do projeto.

### `users`
`id` (uuid v7, PK) · `name` · `phone_country_code` · `phone_number` · `language` (`pt-BR` | `es`) ·
`photo_media_id?` · `created_at` · `updated_at`

- **UNIQUE (`phone_country_code`, `phone_number`)** — materializa "um user por telefone, global,
  cross-tenant".
- O telefone é **credencial**; a identidade é o uuid. É por isso que trocar de telefone preserva
  sessões e memberships.

### `companies`
`id` · `name` · `acronym?` · `city` · `state` · `active` · `created_at` · `updated_at`

- Nasce por **seed** enquanto o console de super admin não existe (a spec já determina esse
  bootstrap).
- `city`/`state` não são enfeite: o DTO de `access/invite-by-token` mostra a empresa a quem foi
  convidado, e essa pessoa precisa reconhecer onde está entrando.

### `memberships`
`id` · `user_id` (FK) · `company_id` (FK) · `roles` (array de `admin` | `driver`) · `active` ·
`created_at` · `updated_at`

- **UNIQUE (`user_id`, `company_id`)** — uma membership por par, com os papéis dentro dela. É isso que
  permite ser admin **e** motorista na mesma empresa sem duplicar linha.
- Desativar é **soft** (preserva histórico).

### `invites`
`id` · `company_id` (FK) · `phone_country_code` · `phone_number` · `name?` · `roles[]` ·
`status` (`pending` | `accepted` | `expired` | `revoked`) · `token` (deep-link, UNIQUE) · `sent_at` ·
`expires_at` · `accepted_at?` · `created_at`

- Agregado **próprio**. Convite **não é** membership — daí o discriminador `type` na lista da tela 18,
  onde convites e membros aparecem juntos.

### `sessions`
`id` · `user_id` (FK) · `token_hash` · `client_hints` (jsonb) · `user_agent` · `created_ip` (inet) ·
`ip_location` (jsonb, nulável) · `created_at` · `last_activity_at` · `expires_at` · `revoked_at?`

- **Cross-company**, com **TTL fixo de 90 dias**: `expires_at` é gravado no `confirm-otp` e nunca
  estendido — depois disso, novo OTP. `last_activity_at` é metadado (para a futura tela de sessões) e
  não alimenta decisão nenhuma. (Justificativa da rejeição do modelo deslizante: ADR-0004.)
- O token vai **hasheado**, como senha: se o banco vazar, os tokens não são reutilizáveis.
- `client_hints` é populado por **dois caminhos**: na Admin Web, a partir dos headers `Sec-CH-UA-*`;
  no app, o cliente monta o mesmo JSON explicitamente (`expo-device` fornece modelo, SO e versão).
  Mesma coluna, mesma forma, origens diferentes.
- `ip_location` fica **nulável e não resolvida** nesta fatia. Gravamos `created_ip`; a resolução
  geo-IP exigiria MaxMind GeoLite2 (arquivo licenciado, ~70MB, a atualizar) ou uma API externa no
  caminho crítico do login. Como o IP fica gravado, dá para resolver retroativamente quando houver
  tela que mostre isso — e hoje não há (`auth/sessions` é marcado como "esperado, sem tela").
  **Precisão real em rede móvel é estado/região**, não cidade: serve como sinal de auditoria de
  segurança, nunca como localização do motorista (essa é do domínio `tracking`, por GPS).

### `otp_codes`
`id` · `phone_country_code` · `phone_number` · `code_hash` · `expires_at` · `attempts` ·
`consumed_at?` · `request_ip` (inet) · `created_at`

- O código vai **hasheado**.
- Esta tabela **é** o rate-limit inteiro: cooldown de 60s, 5 envios/hora e 5 tentativas por código são
  todos consultas de contagem sobre ela, por **telefone e por IP**.

### Privacidade
`created_ip`, `ip_location`, `client_hints` e `request_ip` são dado pessoal (LGPD). A retenção precisa
ser deliberada — não faz parte desta fatia definir a política, mas o ponto fica registrado.

---

## 3. Os dois tokens

> **Decisão e justificativa:** [ADR-0004 — Sessão opaca longa + access token JWT escopado por
> empresa](../../adr/0004-sessao-opaca-e-access-token-jwt.md). Esta seção diz **o que construir**.

- **Refresh token (sessão):** opaco, 32 bytes aleatórios, guardado **hasheado** em
  `sessions.token_hash`. 90 dias (TTL fixo), revogável. **Cross-company** — não carrega
  `company_id`.
- **Access token:** **JWT (HS256)**, TTL ~15 min, com `session_id`, `user_id`, `company_id`,
  `roles[]`. Autenticar um request **não toca o banco**.
- **O banco é consultado no refresh** — é ali que se verifica se a sessão ainda vale antes de forjar
  um access token novo.

O endpoint de refresh **já existe no contrato**: é o mesmo da troca de empresa.

```
confirm-otp  → { companies[] }  + refresh token (cookie ou corpo, ver §4)
                 sessão cross-company, 90d

issue-access-token { company_id }
             → { access_token }   (session_id, user_id, company_id, roles[], ~15min)
             ↑ AQUI o banco confere se a sessão ainda é válida

trocar empresa = issue-access-token { outra_company }
refresh        = issue-access-token { mesma_company }
                 — mesma sessão, sem novo OTP
```

Não se cria um `auth/refresh`.

### Dois Bearers, dois guards
Existem **dois tipos de credencial no mesmo header**, e a distinção é semântica, não sintática:

| Guard | Credencial | Endpoints |
| --- | --- | --- |
| _(nenhum)_ | público | `auth/request-otp`, `auth/confirm-otp` |
| `requireSession` | refresh token (cookie ou header) | `auth/issue-access-token`, `auth/end-session`, `auth/profile`, `auth/my-companies` |
| `requireCompany` | access token (JWT) | todo `access/*` de admin, todo `catalog/*` |

Um access token não serve para listar suas empresas; uma sessão não serve para criar um produtor.
Cada rota declara o seu guard.

**Todo endpoint `requireSession` vive sob `/v1/auth` — por isso `my-companies` é `auth/my-companies`,
não `access/`.** O cookie de sessão da web tem `Path=/v1/auth` (§4); o browser não o envia para
nenhum outro mount point, e os testes não denunciam a violação (`app.inject` ignora o Path).

> **Nota:** `access/invite-by-token` seria um quarto modo (o token do deep-link **é** a credencial),
> mas ele é adiado junto com a tela 16 — ver §6. Quando entrar, entra como endpoint **público**
> parametrizado pelo token, não como um guard novo.

---

## 4. Transporte do refresh token

> **Decisão e justificativa:** [ADR-0005 — Refresh token: cookie httpOnly na web, SecureStore no
> app](../../adr/0005-transporte-do-refresh-token-por-superficie.md).

O que construir:

- **Servidor aceita os dois transportes:**
  `req.cookies.coleta_session ?? bearerFrom(req.headers.authorization)`.
- **Admin Web:** cookie `HttpOnly; Secure; SameSite=Strict; Path=/v1/auth`.
- **App:** `expo-secure-store` + header `Authorization`.
- **Access token nunca é persistido** — só RAM, com *silent refresh* no boot da página.
- **CORS passa a `credentials: true`**, e a allowlist de origens torna-se obrigatória.
- **Regra de segurança com teste:** os endpoints autenticados por cookie **rejeitam**
  `application/x-www-form-urlencoded`, `multipart/form-data` e `text/plain` — content-types simples
  não disparam preflight, e é o preflight que sustenta a defesa anti-CSRF.
- **Dois testes existentes invertem de sinal:** `apps/api/test/cors.test.ts` e
  `packages/sdk/test/http.test.ts`.

---

## 5. Mensageria como porta

> **Decisão e justificativa:** [ADR-0006 — Mensageria é uma porta, não uma
> integração](../../adr/0006-mensageria-como-porta.md).

O que construir: a interface `MessagingPort` (um método, `deliver`; `requester_key` é a identidade
**estável** da entrega lógica — `otp:<otpId>` / `invite:<inviteId>`, reenvio **reusa** a chave — com
as templates `otp` e `invite`), e **apenas o stub de dev**, que escreve no logger. Injetada **como
parâmetro** nos serviços de `auth` e `access` — como `MessagingPort | null`: **em produção ela é
`null`** até a fatia do provedor, e `request-otp`/`create-invite` respondem
`rejected('messaging_unavailable')` sem gerar (nem logar) código algum.

Fora da fatia: tabela de entregas, `messaging/delivery-status`, webhook de callback.

---

## 6. Superfície HTTP

**12 endpoints novos** — todos com consumidor real nesta fatia. Todos seguem a convenção do projeto:
`POST /v1/<domain>/<action>` para comandos, `GET /v1/<domain>/<action>` para consultas; todo write
carrega um `id` UUIDv7 do cliente (identidade + idempotência); `company`/`roles`/`origin`/`author` vêm
**do token, nunca do payload**.

### `auth` (6)

| Endpoint | Guard | Nota |
| --- | --- | --- |
| `POST /v1/auth/request-otp` | público | Reenvio **é o mesmo comando**. Rate-limit: 60s de cooldown, 5/hora por telefone **e** por IP. Código de **6 dígitos**, expira em 10 min. Em produção sem provedor: `rejected('messaging_unavailable')`. |
| `POST /v1/auth/confirm-otp` | público | Máx 5 tentativas por código. Emite a sessão. **Se houver convite pendente para o telefone, converte em membership aqui** (§7). Retorna `{ companies[] }` (0, 1 ou N). **Nunca emite access token.** |
| `POST /v1/auth/issue-access-token` | `requireSession` | Refresh **e** troca de empresa. **Sempre explícito**, mesmo com uma única membership. |
| `POST /v1/auth/end-session` | `requireSession` | `scope: current \| all`. Invalida a sessão; os JWTs já emitidos expiram em ≤15 min. (O parâmetro `session_id?`, que permite revogar um dispositivo específico, entra junto com a tela de sessões.) |
| `GET /v1/auth/profile` | `requireSession` | Nome, telefone, iniciais, idioma, papéis. Alimenta o cabeçalho da Admin Web. |
| `GET /v1/auth/my-companies` | `requireSession` | **Cross-tenant** — servido pela sessão, não pelo access token. Vive em `auth/` porque o cookie de sessão só alcança `/v1/auth` (§3). É o silent refresh inteiro da Admin Web. |

### `access` (6)

| Endpoint | Guard | Nota |
| --- | --- | --- |
| `POST /v1/access/create-invite` | `requireCompany` (admin) | **Hard reject guiado**: membership ativo → "já é membro"; convite pendente → "já convidado" (a UI oferece reenviar). Sem duplicata silenciosa. O token do convite é guardado **hasheado**; o plaintext existe só na mensagem. |
| `POST /v1/access/resend-invite` | `requireCompany` (admin) | Só quando `status = pending`. **Gera token novo** (o hash não se re-lê) — o link antigo morre — e reusa o mesmo `requester_key`. |
| `POST /v1/access/set-roles` | `requireCompany` (admin) | Recebe o **conjunto completo**, não delta. Idempotente. **Hard reject: deixar a empresa sem admin.** |
| `POST /v1/access/set-membership-status` | `requireCompany` (admin) | Soft delete/restore, mesmo comando parametrizado. **Hard reject: desativar o último admin.** |
| `GET /v1/access/members` | `requireCompany` (admin) | Convites e membros na **mesma lista**, discriminados por `type`. Keyset cursor, envelope `{ items[], next_cursor }`, **sem `total`**. `active_total` é campo **à parte** (contador de UI, não metadado de paginação). Ordenação: convites pendentes no topo (recentes primeiro) → ativas A–Z → inativas A–Z. |
| `GET /v1/access/member` | `requireCompany` (admin) | Endpoint dedicado, `MemberDetail ⊃ MemberSummary`, com o bloco `pending_invite`. |

### Adiados — endpoints sem consumidor nesta fatia

A conversão convite → membership acontece **automaticamente** no `confirm-otp` (§7), então o caminho
explícito não é necessário para o ciclo funcionar. Estes ficam para a fatia que trouxer as telas
14 (conta), 15 (meus dados) e 16 (convite):

| Endpoint | Espera por |
| --- | --- |
| `POST /v1/auth/update-profile` | tela 15 |
| `POST /v1/auth/request-phone-change` | tela 15 |
| `POST /v1/auth/confirm-phone-change` | tela 15 |
| `GET /v1/auth/sessions` | sem tela definida ("esperado, sem tela" na spec de produto) |
| `POST /v1/auth/end-session` com `session_id?` | a tela de sessões (o `scope` já entra nesta fatia) |
| `POST /v1/access/accept-invite` | tela 16 (o caminho automático já cobre o ciclo) |
| `GET /v1/access/invite-by-token` | tela 16 |
| `POST /v1/access/revoke-invite` | a própria spec de produto diz: **sem ação na UI**; convite pendente apenas expira por TTL |

**A função de conversão convite → membership é construída nesta fatia** e é a mesma que o
`accept-invite` vai expor depois — não haverá dois códigos de conversão.

**Pendência herdada da spec** (`autenticacao.md:51`, marcada "a grilar"): o que fazer se o **novo**
número de um `confirm-phone-change` tiver um convite pendente. **Decisão registrada:** converte em
membership pelo mesmo caminho idempotente do primeiro login. Vale quando a tela 15 chegar.

---

## 7. Fluxos que merecem ser explícitos

### Convite → membership
Dois caminhos, **idempotentes, convergindo no mesmo resultado**:
- **Automático** — no `auth/confirm-otp` do 1º login daquele telefone, sem tela. É o caminho que
  importa nesta fatia.
- **Explícito** — pela tela 16 (deep-link), via `access/accept-invite`. O endpoint existe; a tela vem
  depois.

Ambos passam pela **mesma função**. Não há dois códigos de conversão.

### Invariante "a empresa nunca fica sem admin"
Hard reject no **servidor**, em `set-roles` e `set-membership-status`. A UI desabilita a ação com o
motivo — mas quem garante é o servidor. Um admin não consegue remover o próprio último papel de admin
nem se desativar deixando a empresa órfã.

### Bootstrap
`pnpm seed` cria a empresa e o primeiro admin (user + membership). **Sem ele, ninguém entra no sistema
recém-migrado** — a spec já previa esse bootstrap por script enquanto o console de super admin não
existe.

---

## 8. SDK

Cirurgia necessária: hoje `createSdk({ baseUrl, token })` **congela o token na construção**. Agora há
dois tokens, um expira a cada 15 min e o outro muda quando se troca de empresa.

**`createSdk({ baseUrl, tokens: TokenStore })`**, onde `TokenStore` é a costura entre as superfícies:

```ts
interface TokenStore {
  getAccessToken(): string | undefined
  setAccessToken(token: string | undefined): void
  getSessionToken(): string | undefined   // web: sempre undefined — o cookie é invisível ao JS
  setSessionToken(token: string | undefined): void
}
```

A camada HTTP ganha **refresh transparente**: num `401`, chama `issue-access-token` com a empresa
corrente, grava o novo access token e **repete o request uma vez**. Se o refresh também falhar, a
sessão morreu — aí propaga para o app, que manda para o login.

Isso vive no SDK, não na web, **de propósito**: o app precisa do mesmo comportamento, e a única coisa
que difere entre as duas superfícies é **onde o token é guardado** (RAM na web, RAM + SecureStore no
app). O `TokenStore` é essa diferença, isolada.

Novos namespaces: `sdk.auth` e `sdk.access`.

---

## 9. Admin Web

- **Tela 30 — login**, em dois passos (telefone → código de 6 dígitos).
- **Seletor de empresa**, logo após o `confirm-otp`. Trata os **três** casos: zero empresas (beco sem
  saída legítimo — um usuário sem membership; a tela precisa dizer isso, não quebrar), uma, ou N.
- **Tela 18 — equipe**: convites e membros na mesma lista, badges por `type`/`status`, busca, filtros,
  e o `active_total` à parte.
- **Tela 19 — convidar**: telefone + papéis. O canal não é escolhido pelo admin.
- **Tela 20 — detalhe do membro**: papéis (set completo, um "Salvar"), reenviar convite,
  desativar/reativar. As ações que violariam a invariante do último admin vêm **desabilitadas com o
  motivo**.
- **`AuthProvider`**: segura o access token em memória, expõe empresa corrente e papéis, protege as
  rotas, e no boot faz o silent refresh.

---

## 10. App (`apps/mobile`)

Apenas a **tela 01 (login)**. É pouco código, porque o SDK já faz o refresh — o app fornece um
`TokenStore` respaldado por `expo-secure-store` e monta o `client_hints` com `expo-device`.

A alternativa (um token semeado via `.env` até o app ganhar login) foi **rejeitada**: é o `dev-auth`
ressuscitado do outro lado, e esse tipo de atalho sobrevive muito mais que um ciclo.

---

## 11. O que esta fatia quebra no código existente

| O quê | Mudança |
| --- | --- |
| `localities.company_id`, `producers.company_id` | Viram **FK real** para `companies`. Migration reprova órfãos. Hoje o isolamento de tenant é convenção; passa a ser **constraint**. |
| Testes de integração de catálogo | Hoje inventam um `company_id` do nada; passam a **semear uma empresa**. |
| Rotas de `catalog` | Trocam `dev-auth` por `requireCompany`. Comandos exigem `admin`; consultas aceitam qualquer membro ativo da empresa (o motorista precisa ler o catálogo). |
| `apps/api/src/plugins/dev-auth.ts` | **Removido.** |
| `DEV_COMPANY_ID`, `DEV_ROLES`, rota `/dev/context` | **Removidos** (config, `.env`, `.env.example`). |
| `apps/api/src/config.ts` | Ganha o segredo de assinatura do JWT (**obrigatório sempre**) e os parâmetros do cookie. |
| `apps/api/src/server.ts:63` | O `throw` que recusa produção é **removido**. É o critério de sucesso da fatia. |
| `CLAUDE.md` | A seção que documenta o `dev-auth` sai; entra a de autenticação real. |
| `apps/api/test/cors.test.ts` | Passa a afirmar `credentials: true`. |
| `packages/sdk/test/http.test.ts` | Passa a afirmar que o SDK **envia** cookies (na web). |
| `createSdk()` | Assinatura muda (`token` → `TokenStore`); os providers de web e app acompanham. |

---

## 12. Testes

Testes **antes** da implementação, como manda o projeto.

### Duas regras são puras e vão para `packages/core`
Do mesmo jeito que a composição de catálogo foi:

- **`access/admin-invariant`** — dadas as memberships atuais e a mudança pretendida, isso zera os
  admins da empresa? Função pura, sem banco.
- **`auth/otp-rate-limit`** — dados os envios/tentativas recentes e o instante atual, este envio passa
  ou é rejeitado, e por qual motivo? Função pura, sem banco.

Ambas são o **coração das decisões** desta fatia, e ambas seriam facilmente enterradas dentro de um
service.

### O relógio é injetável
Metade desta fatia é tempo: cooldown de 60s, código expira em 10 min, access token em 15, sessão em 90
dias. Testar isso com `Date.now()` real produz testes ou lentos ou frágeis. As funções recebem `now`
como parâmetro — a mesma disciplina que já rege a config: **quem constrói decide, quem usa recebe**.

### Integração (Testcontainers, como o catálogo já faz)
Cobre o que de fato importa:
- convite pendente virando membership no **primeiro login OTP**;
- os **hard rejects de último admin** (`set-roles` e `set-membership-status`);
- **sessão revogada não consegue forjar** um access token novo;
- **isolamento de tenant** — um access token da empresa A não lê o catálogo da empresa B;
- rate-limit de OTP (cooldown, 5/hora, 5 tentativas), por telefone **e** por IP;
- **content-type simples é rejeitado** nos endpoints autenticados por cookie (a regra anti-CSRF de §4).

### Contratos, SDK, clientes
- `packages/contracts`: schemas Zod de `auth` e `access`.
- `packages/sdk`: o **refresh-on-401** e o retry único.
- Web e app: fluxo de login, seletor de empresa, telas de equipe — com SDK falso, via `SdkProvider`,
  como já é feito hoje.

---

## 13. Onde moram as decisões

As decisões arquiteturais desta fatia **não vivem nesta spec** — elas sobrevivem a ela, e estão nos
ADRs:

| Decisão | Onde |
| --- | --- |
| Refresh token opaco + access token JWT; `company_id` só no access token; dois guards; morte do `dev-auth` | [ADR-0004](../../adr/0004-sessao-opaca-e-access-token-jwt.md) |
| Cookie `httpOnly` na web, SecureStore no app; access token só em RAM; CORS com credenciais; regra anti-CSRF de content-type | [ADR-0005](../../adr/0005-transporte-do-refresh-token-por-superficie.md) |
| Mensageria como porta, com stub de dev; provedor real adiado | [ADR-0006](../../adr/0006-mensageria-como-porta.md) |

Decisões de **escopo** — que valem só para esta fatia e morrem com ela — ficam aqui mesmo:

- **`ip_location` não é resolvida** nesta fatia; só `created_ip` é gravado (§2).
- **8 endpoints são adiados** por não terem consumidor nesta fatia (§6). A *função* de conversão
  convite → membership é construída agora.
- **`admin-invariant` e `otp-rate-limit` como funções puras** em `packages/core`, com relógio injetado
  (§12) — que é a aplicação do padrão que `catalog/composition.ts` já estabeleceu, não uma decisão
  nova.
- **Pendência herdada** (`autenticacao.md:51`): convite pendente no novo número de um
  `confirm-phone-change` converte pelo mesmo caminho idempotente do primeiro login. Vale quando a tela
  15 chegar.
