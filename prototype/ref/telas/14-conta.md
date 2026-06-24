# 14 · Conta

`screens/14-conta.html` · Papel: **Ambos (admin/motorista)** · Fluxo: **Conta** · Plataforma: iOS/Android (RN)

> Tela de conta: perfil e papéis, empresa atual com troca multi-tenant, seletor "Ver o app como" (Admin+Motorista × Só Motorista) que controla a presença da aba Painel, atalhos de conta e sair.

---

## Propósito
Reunir as configurações da conta do usuário. Mostra perfil (nome, telefone, papéis), a **empresa atual** com opção de **trocar de empresa** (multi-tenant), e o seletor **"Ver o app como"** que grava `localStorage.coleta.papel` (admin/motorista) — controlando se a **aba Painel** (gestão) aparece. Oferece atalhos (Meus dados, Avisos, Ajuda) e o botão **Sair do app**.

## Navegação (de / para)
- **Chega de:** `03-inicio.html` (alvo da seta "Voltar"; e o avatar `.ab-action` "AS" no topo do início liga aqui); `13-painel.html` (`.role-pill` no cabeçalho → `14-conta.html`).
- **Vai para:**
  - `03-inicio.html` — seta "Voltar".
  - `15-meus-dados.html` — link-row "Meus dados".
  - `17-avisos.html` — link-row "Avisos" (badge `3`).
  - `#` — link-row "Ajuda" (sem destino no protótipo).
  - `01-login.html` — botão "Sair do app".

---

## Componentes

### 1. App bar — voltar + título
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Você` · título `Conta`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`; foco visível (global).
- **Interação/navegação:** voltar → `03-inicio.html`.

### 2. Perfil (avatar + nome + papéis)
- **Propósito:** identificar o usuário e seus papéis.
- **Design system:** bloco local `.prof` com `.avatar` (iniciais), `.nm` (display), `.ph.num` (telefone), `.roles` com `.chip.brand` (Admin) e `.chip` + `.dot` (Motorista).
- **Copy/dados (exemplo):** `AS` · `Antônio Silva` · `+55 (34) 9 8123-4567` · chips `Admin`, `Motorista`.
- **Acessibilidade:** telefone em tabular-nums; chips com bom contraste.

### 3. Empresa atual + trocar (multi-tenant)
- **Propósito:** mostrar a empresa em uso e permitir alternar entre empresas do usuário.
- **Design system:** `.section-label` (`Empresa`) + `.card.company-card` (bloco local) com `.cc-ic` (ícone), `.cc-m`/`.cc-t`/`.cc-s` e botão `.btn-ghost` (`Trocar`).
- **Copy/dados (exemplo):** `Laticínio Boa Serra` · `Admin e Motorista` · botão `Trocar`.
- **Acessibilidade:** botão "Trocar" como alvo de toque.
- **Interação/navegação:** `openSheet()` abre a folha "Trocar de empresa".
- **Regra de domínio:** isolamento por empresa e troca de tenant — ver [Q8](../02-arquitetura-e-dominio.md).

### 4. Seletor "Ver o app como" (segmented)
- **Propósito:** alternar entre Admin+Motorista e Só Motorista, controlando a aba Painel.
- **Design system:** `.section-label` (`#modoLabel` `Ver o app como`) + `.seg` (`#papelSeg`) com dois `button[data-papel]` usando `aria-selected`; hint `.field-hint` (`#papelHint`).
- **Copy/dados (exemplo):** botões `Admin + Motorista` / `Só Motorista` · hint `No modo "Só Motorista", a aba **Painel** (gestão) some — fica só a operação de campo.`
- **Acessibilidade:** estado por `aria-selected`; texto explica a consequência da escolha.
- **Interação/navegação:** clicar grava `localStorage.coleta.papel = admin|motorista`, repinta o `aria-selected` e mostra toast (`Modo Motorista · aba Painel escondida` / `Modo Admin + Motorista · aba Painel visível`). É **este** controle que `js/chrome.js` lê para esconder a aba "Painel".
- **Regra de domínio:** papéis admin/motorista no mesmo usuário — ver [Q9](../02-arquitetura-e-dominio.md).

### 5. Lista de conta (link-rows)
- **Propósito:** atalhos para dados, avisos e ajuda.
- **Design system:** `.list-group` com `.link-row` (`.lr-ic`/`.lr-m`>`.lr-t`/`.lr-s`/`.lr-go` ou `.lr-badge`).
- **Copy/dados (exemplo):**
  - `Meus dados` · `Nome e telefone` → `15-meus-dados.html` (chevron).
  - `Avisos` · `Convites, conflitos e rotas` → `17-avisos.html` (badge `3`).
  - `Ajuda` · `Como usar o app` → `#` (chevron).
- **Acessibilidade:** linhas inteiras clicáveis; badge numérico.

### 6. Sair do app + versão
- **Design system:** `.btn.btn-secondary.btn-block.mt20.sair` (texto `--danger`); `.faint.center.mt8`.
- **Copy/dados (exemplo):** `Sair do app` · `Versão 1.0 · Coleta`.
- **Interação/navegação:** clique → `01-login.html`.

### 7. Folha "Trocar de empresa"
- **Propósito:** escolher entre as empresas do usuário.
- **Design system:** `.bsheet-scrim` (`#scrim`) + `.bsheet` (`#sheet`, `role="dialog"` `aria-modal="true"`), `.grab`, `h3`, `.bs-lead`, `.bs-list` com `.opt-card.radio` (primeira `.sel`), `.btn.btn-primary.btn-block.btn-lg` (Confirmar).
- **Copy/dados (exemplo):** título `Trocar de empresa` · lead `Você participa de mais de uma empresa. Escolha em qual quer trabalhar agora.` · opções `Laticínio Boa Serra · Admin e Motorista` (selecionada), `Cooperativa Vale Verde · Motorista` · botão `Confirmar`.
- **Acessibilidade:** diálogo modal; seleção única via `.sel`.
- **Interação/navegação:** clicar numa opção move o `.sel`; `Confirmar`/scrim fecham a folha (`closeSheet()`).

### 8. Toast
- **Design system:** `.toast` (`#toast`).
- **Copy/dados (exemplo):** mensagens do seletor de papel.

---

## Estados
- **Papel = admin (padrão):** seg em `Admin + Motorista`; aba Painel visível.
- **Papel = motorista:** seg em `Só Motorista`; aba Painel escondida (lida por `js/chrome.js`).
- **Folha de empresa fechada/aberta:** scrim + sheet com `.open`.
- **Empresa selecionada:** `.opt-card.sel` na empresa escolhida.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"`/`?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** conteúdo rolável; folha ancora respeitando `env(safe-area-inset-bottom)`; Android sem home indicator (`.plat-android`).
- **Bottom sheet:** "Trocar de empresa" em RN via `Modal` + `@gorhom/bottom-sheet` (ou ActionSheet); scrim = backdrop.
- **Alvos de toque:** ≥44px / ≥48dp — segmented, link-rows, "Trocar", "Confirmar" (64px) e "Sair".
- **Papel-gating:** `localStorage.coleta.papel` deve virar `AsyncStorage` em RN; a navegação (tab/stack) condiciona a aba "Painel" a partir desse valor. O segmented desta tela é a fonte que grava o papel.
- **Mapa RN:** perfil/labels → `Text`/`Image`(avatar); segmented → `Pressable` com estado; link-rows → `Pressable`/`FlatList`; folha → `Modal`+sheet; toast → `Snackbar`; diferenças finas via `Platform.select`.

## Acessibilidade
- Segmented com `aria-selected`; texto explica o efeito na aba Painel.
- Botão "Voltar" 44px; ação primária da folha ≥64px.
- "Sair" em cor de perigo, rótulo claro.
- Foco visível por teclado (global em `app.css`); `prefers-reduced-motion` respeitado.
- Linguagem simples (ambos os públicos).

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8** multi-tenant (troca de empresa), **Q9** papéis admin/motorista (mesmo usuário; o seletor "Ver o app como" controla a aba Painel).
