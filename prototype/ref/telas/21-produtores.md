# 21 · Produtores

Papel: **Admin (laticínio)** · Fluxo: **Gestão** · Plataforma: **app (RN, `screens/21-produtores.html`) + Central web (`web/produtores.html`)**

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. A gestão de produtores existe **nas duas plataformas**. A **web** é a **referência do padrão compartilhado**; onde o app diverge, trata-se de **inconsistência a reconciliar** (web como referência), não de algo a descartar.

**Implementações:**
- **Central web (implementação canônica):** `web/produtores.html` + `web/css/produtores.css` + `web/js/produtores.js`. É a referência do padrão; cadastro/edição é um **modal** (`#prodModal`) que serve tanto **Novo** quanto **Editar** produtor.
- **App RN:** `screens/21-produtores.html`. Lista com busca, localidade e status; **FAB** cria novo e cada **linha** abre `22-produtor-novo.html` (push) como cadastro/edição.

> Lista de produtores da empresa, com busca, localidade e status (Ativo/Inativo); ação para cadastrar novo. Cada linha/ação abre o cadastro do produtor.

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
- **Design system:** `.search.mt4` (lupa + `input`) no app; `.tb-search` no topo da view web (`#prodBusca`).
- **Copy (canônico):** placeholder `Buscar produtor ou localidade` — a busca filtra por nome **e** por localidade (a web filtra a linha inteira, que inclui a localidade).
- ⚠ **Inconsistência a reconciliar:** o app/`screens` usam o placeholder mais curto `Buscar produtor`; a web (referência) usa `Buscar produtor ou localidade`. Unificar o app para o texto canônico.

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

### 5. FAB / botão Novo produtor
- **App (RN):** `.fab` (ícone +), `aria-label="Novo produtor"` → push para `22-produtor-novo.html`.
- **Web (referência):** botão `Novo produtor` (`.btn.btn-primary`) no topo da view (`abrirProd()`) → abre o modal `#prodModal` em modo "novo". Não navega.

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
- **Ação por linha:** botão **Editar** (`.btn.btn-secondary.btn-sm` → `editarProd(this)`) abre o modal `#prodModal` (nome, localidade, telefone, ativo) — **mesmo componente** do **Novo produtor** (`abrirProd()`), trocando título/botão para `Editar produtor` / `Salvar alterações`.
- **Busca:** filtra as linhas no cliente (`#prodBusca` sobre `#prodTbody tr`, por nome **ou** localidade), com estado vazio `Nenhum produtor encontrado.`
- **Validação (referência):** `salvarProd()` **valida o nome** — vazio dispara `Informe o nome do produtor` e bloqueia o salvamento. Ver tela [22](22-produtor-novo.md) para a regra canônica de obrigatórios.
- **Diferença do mobile:** o cadastro/edição é um **modal** no web (`#prodModal`), em vez do push para `22-produtor-novo.html` do app.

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
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q4** produtor pertence a **uma** localidade; **Q8** multi-tenant (`company_id`): produtores pertencem à companhia; **Q16** soft delete (inativar como alternativa à exclusão).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F9** conflito por produtor; **F12** coleta avulsa vinculada a um produtor; **F12** montar rota — todos os produtores **ativos** de uma localidade entram automaticamente.
- Tela relacionada: `22-produtor-novo.html` / `web/produtores.html` modal (cadastro/edição de produtor).

> ⚠ **Protótipo (dado a unificar).** As telas de cadastro usam um conjunto de localidades — *Sítio Boa Vista · Comunidade Pé de Serra · Fazenda Santa Clara · Recanto do Vale · Bairro Rural Ipê* — enquanto a busca global (`web/shell.js`) e o percurso (`web/js/percurso-data.js`) usam outro — *Boa Serra · Cristais · Aguanil*. São **dois universos de dados** no protótipo; unificar a base de localidades quando houver fonte real (não corrigir o HTML agora).
