# Sessão opaca longa + access token JWT escopado por empresa

A autenticação usa **dois tokens de naturezas diferentes**, e não um.

O **refresh token** (a sessão) é **opaco**: 32 bytes aleatórios, guardado **hasheado** na tabela
`sessions`, longo (~90 dias, deslizante) e revogável. Ele é **cross-company** — não carrega
`company_id`.

O **access token** é um **JWT assinado** (HS256), curto (~15 min), com `session_id`, `user_id`,
`company_id` e `roles[]`. É self-contained: **autenticar um request não toca o banco**.

O banco é consultado **no refresh**, não a cada requisição — que é onde a validade da sessão de fato
importa. Uma sessão revogada não consegue forjar um access token novo.

## Considerações

- **Por que o `company_id` fica fora da sessão.** O contrato exige que `auth/confirm-otp` devolva
  `{ session, companies[] }` **antes** de qualquer empresa ser escolhida, que trocar de empresa seja
  "novo access token sobre a **mesma** sessão, sem novo OTP", e que `access/my-companies` seja
  cross-tenant. Se a sessão carregasse `company_id`, um usuário com duas empresas reautenticaria por
  OTP a cada troca.

- **O endpoint de refresh já existia: é o de trocar de empresa.** `auth/issue-access-token
  { company_id }` sobre a sessão corrente. Refrescar = chamar com a mesma empresa; trocar = chamar com
  outra. **Não se cria um `auth/refresh`.**

- **A alternativa rejeitada** era manter os dois tokens opacos e consultar o banco a cada request.
  Dava revogação exata e dispensava gestão de chave, mas paga um lookup por requisição para proteger
  uma janela de 15 minutos. O custo é constante; o benefício, marginal.

- **A revogação não é instantânea, e isso é aceito.** `auth/end-session` invalida a sessão
  imediatamente, mas um JWT já emitido continua válido até expirar — no pior caso, 15 minutos. É o
  preço do access token stateless, e é o que o TTL curto existe para limitar.

## Consequências

- **Dois tipos de credencial trafegam no mesmo header `Authorization`**, e a distinção é semântica:
  endpoints cross-company (`issue-access-token`, `end-session`, `profile`, `my-companies`) são
  autenticados pela **sessão**; endpoints escopados (`access/*` de admin, `catalog/*`) exigem o
  **access token**. O plugin de auth expõe dois guards — `requireSession` e `requireCompany` — e cada
  rota declara o seu.

- O `dev-auth` (plugin, `DEV_COMPANY_ID`, `DEV_ROLES`, `/dev/context`) é **removido**, e com ele o
  `throw` que impedia a API de subir em produção.

- `config.ts` passa a exigir o segredo de assinatura do JWT — obrigatório em todo ambiente.

- No futuro offline, o app guarda a **sessão** (longa) e renova o access token quando tem sinal. Os
  writes de campo vão para a outbox e não precisam de token válido; só o sync precisa, e o sync já
  exige rede.
