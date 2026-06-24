# 21 · Produtores

`screens/21-produtores.html` · Papel: **Admin (laticínio)** · Fluxo: **Gestão** · Plataforma: iOS/Android (RN)

> Lista de produtores da empresa, com busca, localidade e status (Ativo/Inativo); FAB para cadastrar novo. Cada linha abre o cadastro do produtor.

---

## Propósito
Dar ao **admin** o cadastro de produtores do laticínio: nome, localidade e status. A busca filtra a lista; o FAB cria um novo produtor; tocar numa linha abre o cadastro/edição. É a base de vínculo das coletas (avulsas se vinculam a um produtor daqui).

## Navegação (de / para)
- **Chega de:** `13-painel.html` (link-row "Produtores" na seção Gestão).
- **Vai para:**
  - `13-painel.html` — `.ab-back` (Voltar).
  - `22-produtor-novo.html` — qualquer `.row` da lista (edição) e o `.fab` (novo).

---

## Componentes

### 1. App bar — voltar + título
- **Design system:** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"`), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy:** kicker `Cadastros` · título `Produtores`.
- **Interação/navegação:** Voltar → `13-painel.html`.

### 2. Busca
- **Design system:** `.search.mt4` (lupa + `input`).
- **Copy:** placeholder `Buscar produtor`.

### 3. Contador da seção
- **Design system:** `.section-label`.
- **Copy/dados (exemplo):** `42 produtores ativos`.

### 4. Lista de produtores (linhas)
- **Propósito:** localizar e abrir um produtor; ver localidade e status.
- **Design system:** `<a>` `.row` com `.r-lead` (avatar de iniciais, cor padrão), `.r-main`>`.r-title`/`.r-sub` (localidade), `.r-trail` com chip de status: `.chip.ok` + `.dot` (Ativo) ou `.chip` neutro (Inativo).
- **Copy/dados (exemplo):**
  - Maria das Graças · `Sítio Boa Vista` · `Ativo`.
  - José Pereira · `Comunidade Pé de Serra` · `Ativo`.
  - Antônio Bezerra · `Comunidade Pé de Serra` · `Ativo`.
  - Sítio do Zé · `Comunidade Pé de Serra` · `Ativo`.
  - Pedro Lima · `Recanto do Vale` · `Ativo`.
  - Tereza Andrade · `Bairro Rural Ipê` · `Inativo` (chip neutro).
- **Acessibilidade:** linha inteira clicável; status por chip textual (não só cor).
- **Interação/navegação:** qualquer linha → `22-produtor-novo.html` (mesma tela serve de cadastro/edição no protótipo).

### 5. FAB — novo produtor
- **Design system:** `.fab` (ícone +), `aria-label="Novo produtor"`.
- **Interação/navegação:** → `22-produtor-novo.html`.

---

## Estados
- **Padrão:** lista com produtores ativos.
- **Inativo:** chip neutro "Inativo" (vs. `.chip.ok` "Ativo").
- **Busca ativa (esperado):** lista filtrada por nome (não implementado no protótipo).
- **Vazio (esperado):** sem resultados / empresa sem produtores (não desenhado no protótipo).

## Apresentação no painel web (admin · `web/produtores.html`)
No painel web, **Produtores** é um item próprio da navegação lateral (separado de **Localidades**) — não é uma aba de uma tela "Cadastros". A antiga `web/cadastros.html` (Produtores + Localidades em abas segmentadas) foi dividida em duas views.
- **Topo da view (linha única):** **busca à esquerda** (`Buscar produtor ou localidade`) + botão de ação **Novo produtor à direita** (padrão de topo das views web).
- **Tabela:** `.tbl.cards` com colunas `Nome` (`.cell-id` com avatar de iniciais) · `Localidade` · `Status` (`.badge.ok` "Ativo" / `.badge` neutro "Inativo") · ações. No mobile a tabela vira cartões empilhados.
- **Ação por linha:** botão **Editar** (`.btn.btn-secondary.btn-sm`) abre o modal de produtor (nome, localidade, telefone, ativo) — mesmo componente do **Novo produtor**.
- **Busca:** filtra as linhas no cliente (`#prodBusca` sobre `#prodTbody tr`), com estado vazio `Nenhum produtor encontrado.`
- **Diferença do mobile:** o cadastro/edição é um **modal** no web, em vez do push para `22-produtor-novo` do app.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `[data-statusbar]` via `data-platform` (`ios`) / `?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** sem `.home-indicator` nesta tela; no Android usar insets do sistema. FAB respeita `safe-area-inset-bottom`.
- **Sem tab bar:** tela de pilha (push do Painel); usa `.ab-back`.
- **Alvos de toque:** `.ab-back` 44px; linhas amplas; FAB ≥56px cobre 44px/48dp.
- **Mapa RN:** lista → `FlatList` com `Pressable` (importante com 42+ itens — virtualização); busca → `TextInput` controlado (filtro client/server); chips → `View`/`Text`; FAB → `Pressable` flutuante; diferenças finas via `Platform.select`.

## Acessibilidade
- `.ab-back` com `aria-label="Voltar"`; FAB com `aria-label`.
- Status por chip textual, não apenas cor.
- Foco visível por teclado (camada global `app.css`); alvos amplos.

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8** multi-tenant (`company_id`): produtores pertencem à companhia.
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F9** conflito por produtor; **F12** coleta avulsa vinculada a um produtor.
- Tela relacionada: `22-produtor-novo.html` (cadastro/edição de produtor).
