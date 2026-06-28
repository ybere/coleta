# 18 · Usuários

**Papel:** Admin (laticínio) · **Fluxo:** Gestão · **Plataforma:** app (RN, `screens/18-usuarios.html`) + Central web (`web/equipe.html`)

> **Recorte de plataforma (app × web).** A tela de equipe existe **nas duas plataformas** — não há tela legada. A **web** é a **referência do padrão compartilhado**; onde o app diverge, trata-se de **inconsistência a reconciliar** (web como referência), não de algo a descartar. Esta tela **não** tem visualizações ricas exclusivas da web: é uma lista/tabela de pessoas com convidar/editar/(des)ativar nas duas plataformas.

**Implementações:**
- **Central web (referência do padrão):** `web/equipe.html` + `web/css/equipe.css` + `web/js/equipe.js` (a tabela `#pplBody`, o cabeçalho com contagem `#pplCount`, o kebab `#rowMenu` e os modais `#conviteModal`/`#editModal` cobrem as telas 18, 19 e 20 nesta única página).
- **App RN:** `screens/18-usuarios.html` (app bar + busca + lista de linhas `.row` + FAB; o convite e a edição abrem telas próprias — `screens/19-usuario-novo.html` e `screens/20-usuario-detalhe.html`).

> Lista da equipe da empresa (motoristas e admins), com busca, papéis por chip/badge e status de convite. No app, um **FAB** abre o convite e cada **linha** abre o detalhe; na web, um **botão "Convidar usuário"** na toolbar abre o modal e cada linha tem um **kebab ⋮** com Editar / Reenviar / Desativar / Reativar.

---

## Propósito
Permitir que o **admin** veja e gerencie quem tem acesso à empresa: cada linha mostra a pessoa, telefone e seus **papéis** (Admin/Motorista) ou o status `Convite enviado`. A busca filtra por nome/telefone; o FAB abre o convite. Cada linha leva ao detalhe para editar papéis, reenviar convite ou desativar.

## Navegação (de / para)
- **Chega de:** `13-painel.html` (link-row "Usuários" na seção Gestão); `17-avisos.html` (notificação "Convite aceito").
- **Vai para:**
  - `13-painel.html` — `.ab-back` (Voltar).
  - `20-usuario-detalhe.html` — qualquer `.row` da lista.
  - `19-usuario-novo.html` — `.fab` (Convidar usuário).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a seção e voltar ao Painel.
- **Design system:** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"`), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy:** kicker `Laticínio Boa Serra` · título `Usuários`.
- **Interação/navegação:** Voltar → `13-painel.html`.

### 2. Busca
- **Propósito:** filtrar a lista por pessoa ou telefone.
- **Design system:** `.search.mt4` (ícone de lupa + `input`).
- **Copy:** placeholder `Buscar pessoa ou telefone`.
- **Acessibilidade:** campo de texto único; recomenda-se `accessibilityLabel` no app real.

### 3. Contador da seção
- **Design system (app):** `.section-label`.
- **Design system (web):** `.panel-h` com `<h2>Pessoas</h2>` + `.badge#pplCount` (ponto + número).
- **Copy/dados (app):** `4 pessoas` (conta todas as linhas).
- **Copy/dados (web):** `N ativas` / `N ativa` — conta **apenas pessoas ativas** (`renderPessoas()` filtra `state === 'ativo'`), excluindo convites pendentes e inativos.
- **⚠ Inconsistência a reconciliar (web como referência):** a doc/app dizem **"4 pessoas"** e contam todas as linhas; a web tem **5 pessoas** nos dados de exemplo e mostra **"N ativas"** (só ativos). Há duas divergências a reconciliar: (a) o **conjunto de dados** (4 × 5 pessoas) e (b) a **semântica do contador** (total × só ativos). A web (só ativos) é a referência por separar acesso atual de histórico/pendências.

### 4. Lista de pessoas (linhas × tabela)
- **Propósito:** prestação de contas da equipe — pessoa, telefone, papéis e status.
- **Design system (app):** `<a>` `.row` com `.r-lead` (avatar de iniciais; variações de cor `.av-a`/`.av-b`/`.av-c`/`.av-d`), `.r-main`>`.r-title`/`.r-sub.num` (telefone tabular), `.r-trail` com `.rolechips` (flex de chips à direita) usando `.chip.brand` (Admin), `.chip` neutro (Motorista) e `.chip.warn` com `.dot` (Convite enviado).
- **Design system (web):** `table.tbl.cards` (`#pplBody` montado por `renderPessoas()`) com colunas **Pessoa** (`.cell-id` avatar + `.t-strong`), **Telefone** (`.num`), **Papéis** (`.roles-cell` com `.badge.brand` Admin + `.badge` Motorista), **Status** (`.badge` com `.kind` `ok`/`warn`/neutro + `.dot`) e **Ações** (kebab `.iact` → `#rowMenu`). Linhas inativas recebem `opacity:.65`.
- **Copy/dados (exemplo, web `PESSOAS`):**
  - Antônio Silva · `(34) 9 8123-4567` · `Admin` + `Motorista` (mesmo usuário com dois papéis) · `Ativo`.
  - Carla Nunes · `(34) 9 9550-1180` · `Motorista` · `Ativa`.
  - Marcos Teles · `(34) 9 9712-4408` · `Motorista` · `Convite enviado` (pendente).
  - Lúcia Ramos · `(34) 9 8841-0092` · `Admin` · `Ativa`.
  - José Pereira · `(34) 9 9333-2210` · `Motorista` · `Inativo` (só na web; demonstra o soft delete da tela 20).
- **Acessibilidade:** linha/célula identificável; telefone com tabular-nums (`.num`); papéis e status comunicados por texto, não só cor.
- **Interação/navegação:**
  - **App:** qualquer linha `.row` → `20-usuario-detalhe.html`.
  - **Web:** o **kebab ⋮** (`abrirMenu`) abre `#rowMenu` com ações que **variam pelo estado** da pessoa — sempre `Editar pessoa` (modal `#editModal`); `Reenviar convite` quando `pendente`; `Desativar usuário` (destrutivo) quando `ativo`; `Reativar usuário` quando `inativo`. Não há push de tela: editar abre modal, (des)ativar atualiza a linha in-place.
  - **⚠ Inconsistência a reconciliar (web como referência):** o app navega para um detalhe de tela cheia (`20-usuario-detalhe.html`) sem kebab; a web usa **kebab por linha + modal** e expõe **Reativar** (ausente no app). A web é a referência do padrão de ações.
- **Regra de domínio:** um mesmo usuário pode acumular papéis admin + motorista — ver [Q9](../02-arquitetura-e-dominio.md).

### 5. Ação primária — convidar usuário (FAB × botão)
- **Propósito:** ação principal da tela (adicionar pessoa à empresa).
- **Design system (app):** `.fab` (ícone +), `aria-label="Convidar usuário"`.
- **Design system (web):** `.btn.btn-primary` "Convidar usuário" (ícone +) na `.toolbar`.
- **Interação/navegação:**
  - **App:** → `19-usuario-novo.html` (push de tela).
  - **Web:** `abrirConvite()` abre o modal `#conviteModal` (sem navegar) — equivalente da tela 19.
  - **⚠ Inconsistência a reconciliar (web como referência):** app usa FAB + tela própria; web usa botão na toolbar + modal. Mesma intenção, formas distintas.
- **Regra de domínio:** admin convida usuários **da própria companhia** — ver [C5](../05-revisao-de-consistencia.md), [Q8](../02-arquitetura-e-dominio.md).

---

## Estados
- **Padrão:** lista com pessoas ativas e seus papéis.
- **Convite pendente:** status `.warn` "Convite enviado" (pessoa ainda não aceitou); na web a ação extra é `Reenviar convite`.
- **Inativo (web):** linha esmaecida (`opacity:.65`) com status neutro `Inativo`; **não** entra na contagem `N ativas` e ganha a ação `Reativar usuário` — ver soft delete na tela 20.
- **Busca ativa (esperado):** lista filtrada por nome/telefone (não implementado no protótipo, nas duas plataformas).
- **Vazio (esperado):** sem resultados de busca / empresa sem usuários (não desenhado no protótipo).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `[data-statusbar]` via `data-platform` (`ios`) / `?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** sem `.home-indicator` nesta tela; no Android usar insets do sistema. Posicionar o FAB respeitando `safe-area-inset-bottom`.
- **Sem tab bar:** tela de pilha (push a partir do Painel); usa `.ab-back` em vez de tabs.
- **Alvos de toque:** `.ab-back` 44px; linhas com altura confortável; FAB ≥56px cobre 44px/48dp.
- **Mapa RN:** lista → `FlatList` com `Pressable`; busca → `TextInput` controlado (filtro client/server); chips → `View`/`Text`; FAB → `Pressable` flutuante; diferenças finas via `Platform.select`.

## Acessibilidade
- `.ab-back` com `aria-label="Voltar"`; FAB com `aria-label`.
- Papéis e status por chip textual, não apenas cor.
- Foco visível por teclado (camada global `app.css`); alvos amplos.

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8** multi-tenant (`company_id`), **Q9** papéis admin/motorista (mesmo usuário pode ser os dois).
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C5** admin convida usuários da própria companhia.
- Telas relacionadas: [`19-usuario-novo.md`](19-usuario-novo.md), [`20-usuario-detalhe.md`](20-usuario-detalhe.md).
