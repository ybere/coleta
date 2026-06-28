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
- **Validação ⚠:** telefone já é membership **ativo** na empresa, ou já tem **convite pendente** → rejeitar duplicado **ou** redirecionar para reenvio (ver `access/resend-invite`). Decisão fina em Pendências.

### `access/resend-invite` · POST /v1/access/resend-invite · admin · 🌐
- **Payload:** `id`, `convite_id`.
- **Efeito:** re-dispara a Mensageria do convite; o convite **continua pendente**.
- **Validação:** só quando `status = pendente` (hard reject caso contrário).

### `access/revoke-invite` · POST /v1/access/revoke-invite · admin · 🌐 ⚠
- **Payload:** `id`, `convite_id`.
- **Efeito:** Convite → `revogado`.
- **⚠** Existência da ação na UI a confirmar (ver Pendências).

### `access/accept-invite` · POST /v1/access/accept-invite · usuário · 🌐 ⚠
- **Payload:** `id`, `convite_id`.
- **Efeito:** cria **Membership** com os `papeis[]` do convite; Convite → `aceito`.
- **⚠ Duas leituras do aceite** (a reconciliar):
  - **Automático** — no `auth/confirm-otp` do **1º login** do telefone convidado (sem tela), o convite pendente daquele telefone é aceito implicitamente.
  - **Explícito** — pela tela 16 (deep-link de convite), usuário confirma.

### `access/set-roles` · POST /v1/access/set-roles · admin · 🌐
- **Payload:** `id`, `membership_id`, `papeis[]` (**conjunto completo desejado**, não delta).
- **Efeito:** substitui o set de papéis da membership. **Idempotente**.
- **Decisão de agrupamento:** **um** comando "definir papéis" (set completo) em vez de add/remove — a UI confirma o conjunto inteiro num único "Salvar".

### `access/set-membership-status` · POST /v1/access/set-membership-status · admin · 🌐
- **Payload:** `id`, `membership_id`, `ativo: bool`.
- **Efeito:** **soft delete/restore**. `ativo=false` corta o acesso à empresa **preservando histórico**; `true` restaura. **Idempotente**.
- **NOTA:** a UI mostra "Desativar" (destrutivo, com confirmação) e "Reativar" como ações distintas, mas é **o mesmo comando parametrizado**.
- **Validação ⚠:** admin **não** pode desativar a própria membership **nem** remover o seu próprio **último papel de admin** — a empresa nunca pode ficar sem admin (ver Pendências).

---

## Consultas (leitura)

> DTOs em snake_case; ids opacos. Marcadores conforme `00-indice.md`.

### `access/my-companies` · GET /v1/access/my-companies · usuário (cross-tenant, usa a **sessão**, não o token de empresa) · 🔁
- **Parâmetros:** nenhum (resolve pelo user da sessão).
- **DTO** (por empresa): { `empresa_id`, `nome`, `sigla?`, `papeis[]`, `ativa: bool`, `qualidade_ativa?: bool` }.
- **Telas:** 03-inicio, 14-conta.

### `access/members` · GET /v1/access/members · admin · 🔁
- **Parâmetros:** `busca` (nome | telefone), `papel?`, `status?` (`ativo` | `inativo` | `convite_pendente`), paginação.
- **DTO item** (discriminado por `tipo`): { `tipo`: `'membership'` | `'convite'`, `membership_id?`, `convite_id?`, `user_id?` (null se convite), `nome`, `telefone`, `papeis[]`, `status` }.
- **Agregado:** `total_ativos` (separado do total da página — a web conta **só ativos**).
- **Telas:** 18-usuarios (lista + contador + badges). Convites entram na **mesma lista** dos membros, distinguidos pelo discriminador `tipo`.

### `access/member` · GET /v1/access/member · admin · 🌐
- **DTO:** { `membership_id`, `user_id?`, `nome`, `telefone`, `papeis[]`, `status`, `convite_pendente?` { `convite_id`, `enviado_em`, `expira_em` } }.
- **Telas:** 20-usuario-detalhe.
- **Nota:** pode ser `MembroResumo ⊂ MembroDetalhe`, reutilizando `access/members` (ver Pendências).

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

- **Duplicado de convite/telefone:** em `access/create-invite`, rejeitar duplicado vs. redirecionar para `access/resend-invite`.
- **Aceite automático vs explícito:** `access/accept-invite` implícito no `auth/confirm-otp` do 1º login vs. confirmação explícita na tela 16 — escolher (ou suportar ambos).
- **Revogar convite:** confirmar se existe ação na UI (`access/revoke-invite`).
- **Proteção "não remover o próprio admin":** invariante "empresa nunca sem admin" em `access/set-roles` e `access/set-membership-status` — onde validar (soft × hard).
- **Paginação de `access/members`:** cursor vs. offset; ordenação padrão.
- **Detalhe separado vs. reuso:** endpoint `access/member` próprio × `MembroResumo ⊂ MembroDetalhe` reaproveitando `access/members`.
