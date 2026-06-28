# Contrato — Domínio Autenticação & Identidade (OTP → sessão → access token)

> Comandos (escrita) e consultas (leitura) do fluxo de identidade. Esses fluxos agora são endpoints REST `POST /v1/auth/request-otp`, `POST /v1/auth/confirm-otp`, `POST /v1/auth/issue-access-token`, `POST /v1/auth/end-session` (ver [`00-indice.md`](./00-indice.md)); demais writes de perfil são `POST /v1/auth/<action>` (online). Convenções gerais (token, idempotência, ids opacos, resultado offline-aware) em [`../dominios.md`](../dominios.md) e [`00-indice.md`](./00-indice.md) — **não repetidas aqui**.
>
> Lembrete mínimo: `company`/`roles[]`/`origem`/`autor` vêm sempre do **token**, nunca do payload; todo write carrega um `id` UUIDv7 do cliente (= identidade + idempotência); ids são opacos.

---

## Modelo

Login por **OTP por telefone, sem senha** → emite uma **sessão longa deslizante** (teto ~90 dias, renovada a cada uso, encerrável — entidade `sessions`). A sessão é trocada, **sem novo OTP**, por um **access token curto** escopado a **uma única empresa** com seus `roles[]`. Trocar de empresa = emitir **novo access token** sobre a **mesma sessão**.

---

## Comandos (escrita)

> Campos comuns conforme convenção: `id` (UUIDv7 do cliente). Os comandos `auth/request-otp`/`auth/confirm-otp` são **pré-token** (público); os demais exigem sessão ou access token válido.

### `auth/request-otp` · POST /v1/auth/request-otp · público (pré-token) · online
- **Payload:** `id`, `telefone` { `ddi`, `numero` }, `canal_preferido?` (`sms` | `whatsapp`).
- **Efeito:** dispara o código OTP via **Mensageria** (ver [`mensageria.md`](./mensageria.md)). **Reenvio = mesmo comando** (não há verbo separado); o **rate-limit / anti-abuso é do servidor** ⚠.
- **Comprimento do código:** app usa **4 dígitos**, web usa **6 dígitos** ⚠ (a reconciliar — ver Pendências).

### `auth/confirm-otp` · POST /v1/auth/confirm-otp · público (pré-token) · online
- **Payload:** `id`, `telefone` { `ddi`, `numero` }, `codigo`.
- **Efeito:** valida o código → emite uma **sessão longa** (entidade `sessions`). Se o telefone tiver **convite pendente**, dispara a conversão **convite → membership** (ver [`acesso-convites.md`](./acesso-convites.md)).
- **Validação (hard):** código inválido/expirado → `rejeitado` (este é um fluxo síncrono online, não soft).

### `auth/issue-access-token` · POST /v1/auth/issue-access-token · papel-de-ação: sessão · online
- **Payload:** `id`, `empresa_id`.
- **Efeito:** usa a **sessão** corrente (sem novo OTP) → retorna um **access token curto** escopado à empresa, com seus `roles[]`. Usado ao **escolher empresa** (tela 14) e **após aceitar convite**. Trocar de empresa = novo `auth/issue-access-token`, mesma sessão.
- **Atalho:** se o usuário tem **uma única membership**, a emissão pode ser **implícita no `auth/confirm-otp`** ⚠ (a decidir — ver Pendências).

### `auth/end-session` · POST /v1/auth/end-session · papel-de-ação: sessão · online
- **Payload:** `id`, `session_id?`.
- **Efeito:** encerra a sessão (entidade `sessions`) → revoga os access tokens dela. ⚠ não distingue hoje **"este dispositivo"** de **"todas as sessões"** (granularidade em aberto — ver Pendências).

### `auth/update-profile` · POST /v1/auth/update-profile · papel-de-ação: usuário · online (enfileirável)
- **Payload:** `id`, `nome`, `idioma` (`pt-BR` | `es`), `foto_media_id?` 📤 (ver [`midia.md`](./midia.md)).
- **Efeito:** atualiza o perfil do usuário (telas 14/15). **Não altera o telefone** — telefone é credencial (ver abaixo).

### `auth/request-phone-change` · POST /v1/auth/request-phone-change · ⚠ (inferido) · papel-de-ação: usuário · online
- **Modelo:** o telefone **é a credencial** de login; trocá-lo exige um **sub-fluxo OTP do novo número** (`auth/request-otp` + `auth/confirm-otp` apontando o novo telefone) **antes** de efetivar a troca.
- **Status:** documentado como **pendência a grilar** — payload e passos finais ainda não fechados (ver Pendências).

---

## Consultas (leitura)

### `auth/profile` · GET /v1/auth/profile · papel-de-ação: usuário · 🔁
- **DTO:** { `nome`, `telefone` { `ddi`, `numero` }, `iniciais`, `idioma`, `foto_media_id?`, `roles[]` (do token) }.
- **Telas:** 14 (conta), 15 (meus dados). Serve cabeçalho/avatar e a tela de dados.

### `auth/sessions` · GET /v1/auth/sessions · ⚠ (esperado, sem tela explícita) · papel-de-ação: usuário · online
- **DTO (por sessão):** { `session_id`, `dispositivo?`, `criada_em`, `ultima_atividade`, `atual` (bool) }.
- **Uso:** base para encerrar sessão por dispositivo. Sem tela no protótipo — listada como expectativa.

---

## Estados puramente locais (não-servidor)

Estes **não são endpoints** — são estado/preferência do dispositivo, sem write de servidor:

- **Permissão de localização** (tela 02): estado local em AsyncStorage `coleta.localizacao` = `permitida` | `adiada` (F8 persiste "adiada"). É permissão de SO + flag local, não comando.
- **Seletor "Ver o app como"** (tela 14): preferência de UI em `coleta.papel`. Não emite token nem altera `roles[]`; só muda a visão local.

No máximo, no futuro, viram **telemetria opcional** (sujeita a consentimento — ver [`rastreamento.md`](./rastreamento.md)).

---

## Pendências / a grilar

- **Comprimento do OTP:** app (4 dígitos) × web (6 dígitos) ⚠ — reconciliar para um único comprimento.
- **Emissão implícita de access token** quando o usuário tem **uma só membership** (no `auth/confirm-otp`) × sempre exigir `auth/issue-access-token`.
- **Sub-fluxo de troca de telefone** (`auth/request-phone-change`): payload e passos de efetivação.
- **Granularidade de `auth/end-session`:** "este dispositivo" × "todas as sessões".
- **Rate-limit / anti-abuso de OTP:** política de reenvio, janelas e bloqueio no servidor.
- **Perfil/usuário como domínio próprio:** `auth/update-profile`, `auth/profile`, `auth/request-phone-change` poderiam virar um domínio `users`/`profile`; mantidos sob `auth` (Auth & Identidade) por ora — decidir.
