# Contrato — Domínio Autenticação & Identidade (OTP → sessão → access token)

> Comandos (escrita) e consultas (leitura) do fluxo de identidade. Esses fluxos agora são endpoints REST `POST /v1/auth/request-otp`, `POST /v1/auth/confirm-otp`, `POST /v1/auth/issue-access-token`, `POST /v1/auth/end-session` (ver [`00-indice.md`](./00-indice.md)); demais writes de perfil são `POST /v1/auth/<action>` (online). Convenções gerais (token, idempotência, ids opacos, resultado offline-aware) em [`../dominios.md`](../dominios.md) e [`00-indice.md`](./00-indice.md) — **não repetidas aqui**.
>
> Lembrete mínimo: `company`/`roles[]`/`origin`/`author` vêm sempre do **token**, nunca do payload; todo write carrega um `id` UUIDv7 do cliente (= identidade + idempotência); ids são opacos.

---

## Modelo

Login por **OTP por telefone, sem senha** → emite uma **sessão longa deslizante** (teto ~90 dias, renovada a cada uso, encerrável — entidade `sessions`). A sessão é trocada, **sem novo OTP**, por um **access token curto** escopado a **uma única empresa** com seus `roles[]`. Trocar de empresa = emitir **novo access token** sobre a **mesma sessão**.

---

## Comandos (escrita)

> Campos comuns conforme convenção: `id` (UUIDv7 do cliente). Os comandos `auth/request-otp`/`auth/confirm-otp` são **pré-token** (público); os demais exigem sessão ou access token válido.

### `auth/request-otp` · POST /v1/auth/request-otp · público (pré-token) · online
- **Payload:** `id`, `phone` { `country_code`, `number` }.
- **Efeito:** dispara o código OTP via **Mensageria**, que entrega pelo **canal padrão do servidor (WhatsApp prioritário, com fallback automático para SMS — ver [`mensageria.md`](./mensageria.md))**; o usuário **não escolhe o canal**. **Reenvio = mesmo comando** (não há verbo separado).
- **Rate-limit / anti-abuso (decidido — baseline):** cooldown **60s** entre reenvios; máx **5 envios/telefone/hora**; código expira em **10 min**; máx **5 tentativas** de verificação por código (depois invalida → exige novo); limites **por telefone E por IP**. Estouro → `rejected(reason)`.
- **Comprimento do código:** **6 dígitos** no app e na web (decidido — unificado; ~1M combinações, padrão de mercado).

### `auth/confirm-otp` · POST /v1/auth/confirm-otp · público (pré-token) · online
- **Payload:** `id`, `phone` { `country_code`, `number` }, `code`.
- **Efeito:** valida o código → emite uma **sessão longa** (entidade `sessions`). Se o telefone tiver **convite pendente**, dispara a conversão **convite → membership** (ver [`acesso-convites.md`](./acesso-convites.md)).
- **Retorno:** `{ session, companies[] }` — a sessão e as empresas do usuário. **Nunca emite access token aqui** (decidido — fluxo uniforme); o cliente sempre chama `auth/issue-access-token` em seguida, mesmo com **uma só** empresa (`companies[]` pode ter 0, 1 ou N).
- **Validação (hard):** código inválido/expirado → `rejected` (este é um fluxo síncrono online, não soft).

### `auth/issue-access-token` · POST /v1/auth/issue-access-token · papel-de-ação: sessão · online
- **Payload:** `id`, `company_id`.
- **Efeito:** usa a **sessão** corrente (sem novo OTP) → retorna um **access token curto** escopado à empresa, com seus `roles[]`. Usado ao **escolher empresa** (tela 14) e **após aceitar convite**. Trocar de empresa = novo `auth/issue-access-token`, mesma sessão.
- **Sempre explícito (decidido):** mesmo com **uma única membership**, o cliente chama este endpoint após o `auth/confirm-otp` — sem emissão implícita. Fluxo uniforme, um caminho só.

### `auth/end-session` · POST /v1/auth/end-session · papel-de-ação: sessão · online
- **Payload:** `id`, `session_id?` (default = **sessão atual**), `scope?` (`current` | `all`, default `current`).
- **Efeito (decidido — granularidade flexível):** `current` encerra a sessão alvo (a corrente por default, ou a do `session_id` — permite revogar um **dispositivo específico** da lista `auth/sessions`); `all` encerra **todas** as sessões do usuário (logout global / pânico). Encerrar revoga os access tokens da(s) sessão(ões) afetada(s).

### `auth/update-profile` · POST /v1/auth/update-profile · papel-de-ação: usuário · online (enfileirável)
- **Payload:** `id`, `name`, `language` (`pt-BR` | `es`), `photo_media_id?` 📤 (ver [`midia.md`](./midia.md)).
- **Efeito:** atualiza o perfil do usuário (telas 14/15). **Não altera o telefone** — telefone é credencial (ver abaixo).

### `auth/request-phone-change` · POST /v1/auth/request-phone-change · papel-de-ação: usuário (sessão ativa) · online
- **Payload:** `id`, `new_phone` { `country_code`, `number` }.
- **Efeito:** envia um **OTP ao NOVO número** (via Mensageria — ver [`mensageria.md`](./mensageria.md)), **reusando a infra e o rate-limit de OTP** (cooldown 60s, máx 5/hora, expira 10 min, máx 5 tentativas — ver `auth/request-otp`). Exige **sessão ativa** (é o usuário logado trocando a própria credencial).

### `auth/confirm-phone-change` · POST /v1/auth/confirm-phone-change · papel-de-ação: usuário (sessão ativa) · online
- **Payload:** `id`, `new_phone` { `country_code`, `number` }, `code`.
- **Efeito:** valida o código → **troca o `phone` do User**. O telefone é só credencial; **identidade é o UUID do User**, então **sessões e memberships permanecem**.
- **Validação (hard):** código inválido/expirado → `rejected`; **novo número já pertencente a outro User → `rejected`** (telefone é único global por User). ⚠ se o novo número tinha convite pendente, definir tratamento (a grilar).

---

## Consultas (leitura)

### `auth/profile` · GET /v1/auth/profile · papel-de-ação: usuário · 🔁
- **DTO:** { `name`, `phone` { `country_code`, `number` }, `initials`, `language`, `photo_media_id?`, `roles[]` (do token) }.
- **Telas:** 14 (conta), 15 (meus dados). Serve cabeçalho/avatar e a tela de dados.

### `auth/sessions` · GET /v1/auth/sessions · ⚠ (esperado, sem tela explícita) · papel-de-ação: usuário · online
- **DTO (por sessão):** { `session_id`, `device?`, `created_at`, `last_activity`, `current` (bool) }.
- **Uso:** base para encerrar sessão por dispositivo. Sem tela no protótipo — listada como expectativa.

---

## Estados puramente locais (não-servidor)

Estes **não são endpoints** — são estado/preferência do dispositivo, sem write de servidor:

- **Permissão de localização** (tela 02): a **permissão do SO + flag local** em AsyncStorage `coleta.location` = `granted` | `deferred` (F8 persiste "deferred") são **estado do dispositivo, não comando** — controlam o comportamento do app offline. **Porém** a **decisão de consentimento** é **adicionalmente registrada no servidor para auditoria** via `tracking/location-consent` (decisão de grill — ver [`rastreamento.md`](./rastreamento.md)). Ou seja: o que dirige o app é local; o registro de auditoria é server-side.
- **Seletor "Ver o app como"** (tela 14): preferência de UI em `coleta.role`. Não emite token nem altera `roles[]`; só muda a visão local. **(Este sim é puramente local.)**

---

## Pendências / a grilar

- ✅ **Comprimento do OTP (resolvido):** **6 dígitos** no app e na web.
- ✅ **Emissão de access token (resolvido):** **sempre explícita** via `auth/issue-access-token`, mesmo com uma só membership (`auth/confirm-otp` retorna `{ session, companies[] }`).
- ✅ **Sub-fluxo de troca de telefone (resolvido):** dois passos dedicados — `auth/request-phone-change` (OTP ao novo número) + `auth/confirm-phone-change` (código → troca). Novo número não pode pertencer a outro User.
- ✅ **Granularidade de `auth/end-session` (resolvido):** `session_id?` (default atual) + `escopo: atual | todas` — cobre este dispositivo, dispositivo específico e logout global.
- ✅ **Rate-limit / anti-abuso de OTP (resolvido):** cooldown 60s; máx 5 envios/telefone/hora; expira 10 min; máx 5 tentativas/código; escopo telefone + IP.
- ✅ **Perfil sob `auth` (resolvido):** perfil/identidade permanecem em `auth` (Auth & Identidade); não se cria domínio `users`/`profile`.
