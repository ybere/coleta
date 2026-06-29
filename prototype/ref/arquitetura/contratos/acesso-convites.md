# Contrato — Domínio Acesso & Vínculos (Tenancy) + Convites

> Casos de uso de gestão de equipe: quem tem acesso a uma empresa, com quais papéis, e como entra (convite → membership). Comandos: `POST /v1/access/<action>` (online) ou no lote do `POST /v1/sync/push` (offline); consultas: `GET /v1/access/<action>` (online) ou pull unificado (motorista). Base de domínio e marcadores em [`../dominios.md`](../dominios.md); superfície HTTP, template e legenda em [`00-indice.md`](./00-indice.md) — **não reexplicados aqui**.
>
> Convenções (ver `00-indice.md` §Convenções): `company` + `roles[]` + `origem`/`autor` vêm do **token**, nunca do payload; cada write carrega **um `id` UUIDv7 do cliente** (identidade + idempotência); ids **opacos** ao usuário.

---

## Modelo

- **User** — um por **telefone** (global, cross-tenant). Não há cadastro por e-mail.
- **Membership** `(user, company, papeis[])` — o mesmo user pode ser **admin E motorista** na mesma empresa. Admin opera/convida **só a própria empresa** (a `company` do token).
- **Convite** — agregado próprio (`pendente | aceito | expirado | revogado`), **sem e-mail**, por telefone via **Mensageria**; vira membership no **1º login OTP** daquele telefone. Desativar/reativar membership é **soft** (preserva histórico).

---

## Comandos (escrita)

> Campos comuns: `id` (UUIDv7 do cliente = identidade do write + idempotência). `company`/`autor`/`origem` **não** vão no payload.

### `access/create-invite` · POST /v1/access/create-invite · admin · 🌐
- **Payload:** `id`, `telefone` { `ddi`, `numero` }, `nome?`, `papeis[]` (≥1: `admin` | `motorista`).
- **Efeito:** cria **Convite** *pendente* na `company` do token e dispara **Mensageria** (link + código por SMS/WhatsApp). O **canal não é escolhido pelo admin** — é decisão da Mensageria.
- **Validação (decisão fechada — hard reject guiado):** sem duplicata silenciosa.
  - telefone já é **membership ativo** na empresa → `rejeitado` "já é membro".
  - telefone com **convite pendente** → `rejeitado` "já convidado"; a UI oferece **reenviar** (`access/resend-invite`).

### `access/resend-invite` · POST /v1/access/resend-invite · admin · 🌐
- **Payload:** `id`, `convite_id`.
- **Efeito:** re-dispara a Mensageria do convite; o convite **continua pendente**.
- **Validação:** só quando `status = pendente` (hard reject caso contrário).

### `access/revoke-invite` · POST /v1/access/revoke-invite · admin · 🌐
- **Payload:** `id`, `convite_id`.
- **Efeito:** Convite → `revogado`.
- **Decisão (UI):** **sem ação de revogar na UI** por ora — convite pendente **apenas expira** (via TTL/estado `expirado`). O comando **permanece como API/futuro**, documentado mas **não exposto na UI** agora.

### `access/accept-invite` · POST /v1/access/accept-invite · usuário · 🌐
- **Payload:** `id`, `convite_id`.
- **Efeito:** cria **Membership** com os `papeis[]` do convite; Convite → `aceito`.
- **Decisão (ambos os caminhos, idempotentes — convergem para o mesmo resultado):**
  - **Automático** — no `auth/confirm-otp` do **1º login** do telefone convidado (sem tela), o convite pendente daquele telefone é aceito implicitamente.
  - **Explícito** — pela tela 16 (deep-link de convite), usuário confirma.

### `access/set-roles` · POST /v1/access/set-roles · admin · 🌐
- **Payload:** `id`, `membership_id`, `papeis[]` (**conjunto completo desejado**, não delta).
- **Efeito:** substitui o set de papéis da membership. **Idempotente**.
- **Decisão de agrupamento:** **um** comando "definir papéis" (set completo) em vez de add/remove — a UI confirma o conjunto inteiro num único "Salvar".
- **Validação (decisão fechada — hard reject no servidor):** remover o **último papel admin** da empresa → `rejeitado` (hard). Admin **não** pode remover o próprio último papel admin de forma a deixar a empresa sem admin. A UI desabilita a ação com o motivo. Invariante: **empresa nunca sem admin**.

### `access/set-membership-status` · POST /v1/access/set-membership-status · admin · 🌐
- **Payload:** `id`, `membership_id`, `ativo: bool`.
- **Efeito:** **soft delete/restore**. `ativo=false` corta o acesso à empresa **preservando histórico**; `true` restaura. **Idempotente**.
- **NOTA:** a UI mostra "Desativar" (destrutivo, com confirmação) e "Reativar" como ações distintas, mas é **o mesmo comando parametrizado**.
- **Validação (decisão fechada — hard reject no servidor):** desativar o **último admin** da empresa → `rejeitado` (hard). Admin **não** pode desativar a própria membership de forma a deixar a empresa sem admin. A UI desabilita a ação com o motivo. Invariante: **empresa nunca sem admin**.

---

## Consultas (leitura)

> DTOs em snake_case; ids opacos. Marcadores conforme `00-indice.md`.

### `access/my-companies` · GET /v1/access/my-companies · usuário (cross-tenant, usa a **sessão**, não o token de empresa) · 🔁
- **Parâmetros:** nenhum (resolve pelo user da sessão).
- **DTO** (por empresa): { `empresa_id`, `nome`, `sigla?`, `papeis[]`, `ativa: bool`, `qualidade_ativa?: bool` }.
- **Telas:** 03-inicio, 14-conta.

### `access/members` · GET /v1/access/members · admin · 🔁
- **Parâmetros:** `busca` (nome | telefone), `papel?`, `status?` (`ativo` | `inativo` | `convite_pendente`), `cursor?`, `limit?` (cursor keyset — envelope `{ items[], next_cursor }`, convenção 6).
- **DTO item** (discriminado por `tipo`): { `tipo`: `'membership'` | `'convite'`, `membership_id?`, `convite_id?`, `user_id?` (null se convite), `nome`, `telefone`, `papeis[]`, `status` }.
- **Agregado:** `total_ativos` (**contador de UI à parte**, não metadado de paginação — a web conta **só ativos**; o envelope de lista **não** traz total de resultados).
- **Ordenação (decisão fechada):** **convites pendentes no topo** (mais recentes primeiro) → **memberships ativas por nome A–Z** → **inativas por nome A–Z**.
- **Telas:** 18-usuarios (lista + contador + badges). Convites entram na **mesma lista** dos membros, distinguidos pelo discriminador `tipo`.

### `access/member` · GET /v1/access/member · admin · 🌐
- **DTO** (`MembroDetalhe ⊃ MembroResumo`): { `membership_id`, `user_id?`, `nome`, `telefone`, `papeis[]`, `status`, `convite_pendente?` { `convite_id`, `enviado_em`, `expira_em` } }.
- **Telas:** 20-usuario-detalhe.
- **Decisão (fechada):** **endpoint próprio dedicado** retornando o detalhe rico (`MembroDetalhe ⊃ MembroResumo`), incluindo o bloco `convite_pendente`. A lista (`access/members`) traz **só o resumo** (`MembroResumo`).

### `access/invite-by-token` · GET /v1/access/invite-by-token · token de convite (deep-link) · 🌐
- **Parâmetros:** token do convite (vem no deep-link).
- **DTO:** { `convite_id`, `empresa` { `nome`, `cidade`, `uf` }, `papeis[]`, `convidado` { `nome`, `iniciais` }, `status` }.
- **Telas:** 16-convite. UI trata `status` `expirado`/`revogado`.

---

## Notas

- **"Ver o app como"** (tela 14) é **preferência de UI local** (`coleta.papel`), **não** um comando — só alterna a visão de quem tem papel duplo.
- **Convite ≠ membership:** convites aparecem misturados na lista de membros (tela 18), mas são **entidade distinta** — daí o discriminador `tipo`.

---

## Pendências / a grilar

- ✅ **Duplicado de convite/telefone:** resolvido — `access/create-invite` faz **hard reject guiado** (membership ativo → "já é membro"; convite pendente → "já convidado" + reenviar). Sem duplicata silenciosa.
- ✅ **Aceite automático vs explícito:** resolvido — `access/accept-invite` suporta **ambos** os caminhos, idempotentes (automático no `auth/confirm-otp` do 1º login + explícito na tela 16), convergindo para o mesmo resultado.
- ✅ **Revogar convite:** resolvido — **sem ação de revogar na UI** por ora (convite pendente apenas expira); `access/revoke-invite` permanece como API/futuro.
- ✅ **Proteção "não remover o próprio admin":** resolvido — invariante "empresa nunca sem admin" por **hard reject no servidor** em `access/set-roles` e `access/set-membership-status`; UI desabilita a ação com o motivo.
- ✅ **Ordenação padrão de `access/members`:** resolvido — convites pendentes no topo (mais recentes primeiro) → ativas por nome A–Z → inativas por nome A–Z.
- ✅ **Detalhe separado vs. reuso:** resolvido — **endpoint `access/member` próprio dedicado** (`MembroDetalhe ⊃ MembroResumo`); a lista traz só o resumo.
