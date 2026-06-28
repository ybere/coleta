# 20 · Editar pessoa

**Papel:** Admin (laticínio) · **Fluxo:** Gestão · **Plataforma:** app (RN, `screens/20-usuario-detalhe.html`) + Central web (`web/equipe.html`, modal `#editModal` + kebab `#rowMenu`)

> **Recorte de plataforma (app × web).** A edição de pessoa existe **nas duas plataformas** — não há tela legada. A **web** é a **referência do padrão compartilhado**; onde o app diverge, trata-se de **inconsistência a reconciliar** (web como referência). No app é uma **tela de pilha** (push a partir da linha); na web os papéis ficam num **modal** (`#editModal`) e as ações de status (reenviar / desativar / reativar) vivem no **kebab ⋮** da linha (tela 18).

**Implementações:**
- **Central web (referência do padrão):** modal `#editModal` (toggles de papéis) + ações no `#rowMenu` da tela 18, com `abrirEditar()`/`salvarEditar()`/`reenviarConvite()`/`desativar()`/`reativar()` em `web/js/equipe.js`. **O soft delete (desativar/reativar) tem efeito real** sobre os dados.
- **App RN:** `screens/20-usuario-detalhe.html` (tela cheia: cabeçalho do usuário, toggles de papéis e link-rows de ação).

> Editar o acesso de uma pessoa: ligar/desligar os papéis (Motorista/Admin), reenviar o convite por SMS/WhatsApp e **desativar/reativar** (soft delete que preserva o histórico).

---

## Propósito
Editar o acesso de uma pessoa já existente: ligar/desligar os **papéis** Motorista e Admin, **reenviar** o convite por SMS/WhatsApp e **desativar/reativar** o usuário (bloqueia/restaura o acesso, sempre preservando o histórico — soft delete). Na web os papéis são confirmados com "Salvar alterações" (modal); no app, com o botão "Salvar alterações" da tela.

## Navegação (de / para)
- **App:**
  - **Chega de:** `18-usuarios.html` (qualquer `.row` da lista).
  - **Vai para:** `18-usuarios.html` — `.ab-back` (Voltar) e após `salvar()` (redireciona ~1,1 s depois do toast).
- **Web:** sem navegação de tela — o kebab da linha abre o modal `#editModal` (papéis) ou dispara reenviar/desativar/reativar in-place sobre a tabela de `equipe.html`.

---

## Componentes

### 1. App bar — voltar + título
- **Design system:** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"`), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy:** kicker `Usuário` · título `Editar pessoa`.
- **Interação/navegação:** Voltar → `18-usuarios.html`.

### 2. Cabeçalho do usuário (uhead × cabeçalho do modal)
- **Propósito:** identificar a pessoa e seu status de acesso.
- **Design system (app):** `.uhead` customizado com `.avatar` 64px (iniciais), `.nm` (nome, display), `.ph.num` (telefone tabular) e chip `.chip.ok` com `.dot` (status).
- **Design system (web):** cabeçalho do `#editModal` com `<h3>Editar pessoa</h3>` + `.m-lead` (`#ed-nome` · `.num#ed-tel`). O **status** não fica no modal: é a coluna **Status** da tabela da tela 18 (badge `ok`/`warn`/neutro).
- **Copy/dados (exemplo):** avatar `CN` · nome `Carla Nunes` · telefone `+55 (34) 9 9550-1180` · status `Ativa`.
- **Acessibilidade:** telefone com tabular-nums; status por badge/chip textual.

### 3. Papéis nesta empresa (toggles)
- **Propósito:** ligar/desligar cada papel independentemente.
- **Design system (app):** `.section-label` `Papéis nesta empresa`; dois `.toggle-row` (cada um com `.tr-ic` ícone, `.tr-main`>`.tr-t`/`.tr-s`, `.switch` com `input[type=checkbox]` + `.track`).
- **Design system (web):** `.m-sub` `Papéis nesta empresa` + duas `.role-row` com `.switch` (`#ed-motorista`/`#ed-admin`) — mesmo controle de toggle, dentro do modal `#editModal`.
- **Copy/dados (exemplo):**
  - Motorista — `Faz a coleta no campo` · switch **ligado** (`checked`).
  - Admin — `Gerencia rotas, dados e correções` · switch desligado.
- **Acessibilidade:** switch é checkbox real com `label`; no app real expor `accessibilityRole="switch"` + estado.
- **Regra de domínio:** papéis acumuláveis admin/motorista — ver [Q9](../02-arquitetura-e-dominio.md).

### 4. Ações (link-rows × kebab) — reenviar, desativar e reativar
- **Propósito:** reenviar o convite e **alternar o estado de acesso** (soft delete) do usuário.
- **Design system (app):** `.section-label` `Ações`; `.list-group` com `.link-row`:
  - Reenviar — `.lr-ic` (envio) + `.lr-m`>`.lr-t`/`.lr-s` + `.lr-go` (chevron).
  - Desativar — `.link-row.danger-row` com `.lr-ic` em `--danger-wash`/`--danger` (lixeira); **sem** chevron.
- **Design system (web):** itens do `#rowMenu` da tela 18 (`.rm-item`, ícone + nome), montados por estado: `Reenviar convite` (pendente), `Desativar usuário` (`.danger`, quando ativo), `Reativar usuário` (quando inativo).
- **Copy/dados (exemplo):**
  - `Reenviar convite` · (app) `Por SMS ou WhatsApp`.
  - `Desativar usuário` · `Mantém o histórico, bloqueia o acesso`.
  - `Reativar usuário` (web) · restaura o acesso preservando o histórico.
- **Interação/navegação:**
  - **Reenviar:** app `reenviar()` → toast `Convite reenviado`; web `reenviarConvite(idx)` → toast `Convite reenviado para <nome>`.
  - **Desativar (soft delete real — web é a referência):** `desativar(idx)` muda `state` para `inativo`, status `Inativo`, **re-renderiza a tabela** (linha esmaecida, sai da contagem `N ativas`, troca o kebab para `Reativar`) e dispara toast `<nome> desativado`.
  - **Reativar (web):** `reativar(idx)` volta `state` para `ativo`, status `Ativo`/`Ativa`, re-renderiza e dispara toast `<nome> reativado`.
  - **⚠ Inconsistência a reconciliar (web como referência):** no app o "Desativar" faz `return false` (sem efeito e sem confirmação) e **não há Reativar**. A web implementa o **soft delete canônico** (desativar/reativar com efeito real, preservando histórico, coerente com o domínio); a versão do app é a que deve ser reconciliada — adicionar efeito real, "Reativar usuário" e uma confirmação na ação destrutiva.
- **Regra de domínio:** soft delete em tudo — desativar **preserva o histórico** (não exclui) e é reversível por reativar, coerente com correção/auditoria do laticínio ([§3.1](../03-refinamentos.md)).

### 5. Ação primária — Salvar alterações (papéis)
- **Design system (app):** bloco `.actions` (padding com `env(safe-area-inset-bottom)`); `.btn.btn-primary.btn-block.btn-lg`.
- **Design system (web):** `.m-actions` do `#editModal` (`.btn.btn-secondary` Cancelar + `.btn.btn-primary` Salvar alterações).
- **Copy:** `Salvar alterações`.
- **Interação/navegação:**
  - **App:** `salvar()` → toast `Alterações salvas` e redireciona para `18-usuarios.html` após ~1,1 s.
  - **Web:** `salvarEditar()` grava os papéis em `PESSOAS[edIdx]`, re-renderiza a tabela, fecha o modal e mostra `Alterações salvas` (sem navegar).

### 6. Toast
- **Design system:** `.toast` (`#toast`), classe `.show`.
- **Copy:** `Convite reenviado` (web: `Convite reenviado para <nome>`) / `Alterações salvas` / `<nome> desativado` / `<nome> reativado`.

---

## Estados
- **Padrão:** usuário ativo, Motorista ligado, Admin desligado.
- **Status do usuário:** `Ativo`/`Ativa` (badge `.ok`), `Convite enviado` (badge `.warn`), `Inativo` (badge neutro). Na web o status é a coluna da tabela (tela 18); no app, o chip do cabeçalho.
- **Toggles:** cada papel liga/desliga independentemente.
- **Reenviar:** toast de confirmação, permanece na tela/lista.
- **Desativado (web — soft delete real):** estado `inativo`, linha esmaecida, fora da contagem `N ativas`, kebab passa a oferecer **Reativar usuário**. O app ainda **não** aplica efeito (a reconciliar). Confirmação na ação destrutiva é esperada nas duas plataformas (web ainda sem guarda).
- **Reativado (web):** volta a `ativo`, reentra na contagem, kebab volta a oferecer **Desativar**.
- **Salvar (papéis):** toast; app redireciona para a lista, web fecha o modal in-place.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `[data-statusbar]` via `data-platform` (`ios`) / `?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** bloco `.actions` usa `env(safe-area-inset-bottom)`; em RN, `useSafeAreaInsets()`.
- **Sem tab bar:** tela de pilha; usa `.ab-back`.
- **Switches:** `.switch` → `Switch` nativo do RN (`Platform.select` para estilizar; iOS verde × Material track).
- **Ação destrutiva:** "Desativar" em RN deve usar `Alert`/bottom sheet de confirmação (`ActionSheetIOS` destrutivo no iOS).
- **Alvos de toque:** `.ab-back` 44px; toggle-rows e link-rows amplos; botão `.btn-lg` ≥64px — cobrem 44px/48dp.
- **Mapa RN:** cabeçalho → `View`/`Text`; papéis → `Switch`; ações → `Pressable`/`List`; reenviar → deep link SMS/WhatsApp; persistência → `AsyncStorage`/API; diferenças finas via `Platform.select`.

## Acessibilidade
- `.ab-back` com `aria-label="Voltar"`.
- Switches com label associado; ação destrutiva sinalizada por cor (`--danger`) e texto.
- Foco visível por teclado (camada global `app.css`); alvos amplos.
- Linguagem simples; subtítulos explicam o efeito de cada ação.

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8** multi-tenant (`company_id`), **Q9** papéis admin/motorista (mesmo usuário pode ser os dois).
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.1** preservação de histórico / poderes de correção do laticínio.
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C5** gestão de usuários da própria companhia.
- Telas relacionadas: [`18-usuarios.md`](18-usuarios.md), [`19-usuario-novo.md`](19-usuario-novo.md).
