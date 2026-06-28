# 23 · Localidades

Papel: **Admin** · Fluxo: **Gestão (cadastros)** · Plataforma: **app (RN, `screens/23-localidades.html`) + Central web (`web/localidades.html`)**

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. A gestão de localidades existe **nas duas plataformas**. A **web** é a **referência do padrão compartilhado** e é **mais rica**: além de criar, ela **edita** a localidade e **vincula/desvincula produtores** (chips) e captura **ponto no mapa em tela cheia**. Onde o app diverge ou não tem o recurso, é **inconsistência a reconciliar** (web como referência), não algo a descartar.

**Implementações:**
- **Central web (implementação canônica):** `web/localidades.html` + `web/css/localidades.css` + `web/js/localidades.js`. Cadastro **e edição** via modal `#locModal` (`.modal.modal-lg`) — mesmo componente para **Nova localidade** e **Editar localidade** —, com mapa em tela cheia (`#mapFs`) e chips de produtores vinculados.
- **App RN:** `screens/23-localidades.html` — lista + **criação** por bottom sheet (`#sheet`) com apenas nome + endereço/referência; sem edição nem vínculo de produtores.

> Lista as localidades (pontos de parada da rota) com a contagem de produtores de cada uma. No app, criar nova localidade acontece em um bottom sheet acionado pelo FAB; na web, criar/editar acontece no modal de localidade.

---

## Propósito
Dar uma visão geral das **localidades** cadastradas — cada uma é um ponto de parada da rota e pode ter um ou vários produtores. Permite criar uma nova localidade por meio de uma folha inferior (bottom sheet) com nome e endereço/referência. Não há rótulo de tanque (comunitário/próprio); localidade é só o ponto de parada.

## Navegação (de / para)
- **App:** chega de `13-painel.html` (`.link-row` Gestão); botão "Voltar" (app bar) volta a ele. Permanece na própria tela ao criar (bottom sheet salva, fecha e mostra toast).
- **Web (referência):** item **Localidades** na sidebar; criar/editar acontece no modal `#locModal` (sem navegar). Mapa em tela cheia abre/fecha sobreposto à própria view.

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a seção e permitir recuar.
- **Design system:** `.appbar`, `.ab-back` (44px), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Cadastros` · título `Localidades`.
- **Acessibilidade:** `.ab-back` com `aria-label="Voltar"`; foco visível (camada global `app.css`).
- **Interação/navegação:** voltar → `13-painel.html`.

### 2. Rótulo de contagem
- **Propósito:** mostrar quantas localidades existem.
- **Design system:** `.section-label`.
- **Copy/dados (exemplo):** `5 localidades`.
- **Acessibilidade:** cabeçalho de seção; pode ser anunciado com `accessibilityRole="header"` em RN.

### 3. Lista de localidades (linhas)
- **Propósito:** listar cada localidade com a contagem de produtores.
- **Design system:** `.row` > `.r-lead` (ícone de pino de mapa, SVG 20px; cor sobrescrita inline para wash verde/`--brand`) + `.r-main` (`.r-title`/`.r-sub`).
- **Copy/dados (exemplo):**
  - `Sítio Boa Vista` — `3 produtores`
  - `Comunidade Pé de Serra` — `4 produtores`
  - `Fazenda Santa Clara` — `2 produtores`
  - `Recanto do Vale` — `3 produtores`
  - `Bairro Rural Ipê` — `2 produtores`
- **Acessibilidade:** ícone `.r-lead` decorativo; cada linha deve ser um item legível como "nome, N produtores".
- **Interação/navegação:**
  - **Web (referência):** cada linha tem botão **Editar** (`.btn.btn-secondary.btn-sm` → `editarLoc(this)`) que abre o modal de localidade já preenchido (nome, mapa derivado, produtores vinculados).
  - **App:** no protótipo as linhas **não** são clicáveis (sem destino/edição). ⚠ **Inconsistência a reconciliar:** o app não oferece **edição** nem **vínculo de produtores** — comportamento canônico (web) a portar para o app.
- **Regra de domínio:** localidade com 1..N produtores; cada produtor pertence a **uma** localidade — ver [Q4](../02-arquitetura-e-dominio.md).

### 4. FAB / botão Nova localidade
- **App (RN):** `.fab` (botão flutuante, ícone "+" SVG 26px), `aria-label="Nova localidade"` → `openSheet()` abre o bottom sheet de criação.
- **Web (referência):** botão `Nova localidade` (`.btn.btn-primary`) no topo da view → `abrirLoc()` abre o modal `#locModal` em modo "novo".
- **Acessibilidade:** rótulo presente; alvo cobre 44px/48dp.

### 5. Captura de nova/editar localidade
> Duas formas, uma por plataforma. A **web** (referência) é mais rica e serve **criar e editar**; o **app** só **cria**.

#### 5a. App — Bottom sheet (criação)
- **Propósito:** capturar nome e endereço/referência de uma nova localidade.
- **Design system:** `.bsheet-scrim#scrim` + `.bsheet#sheet` (`role="dialog"`, `aria-modal="true"`) > `.grab`, `h3`, `.bs-lead`, dois `.field` (segundo com `.mt16`) e botão.
- **Copy/dados (exemplo):** título `Nova localidade` · lead `Um ponto de parada da rota. Pode ter um ou vários produtores.` · campo 1 `Nome *` (placeholder `Ex.: Recanto do Vale`) · campo 2 `Endereço / referência` (placeholder `Estrada, km, ponto de referência`) · botão `Salvar localidade`.
- **Acessibilidade:** `role="dialog"`/`aria-modal`; foco deve mover para a folha ao abrir e voltar ao FAB ao fechar; `.grab` é alça decorativa. Em RN gerenciar foco e fechar por gesto/scrim.
- **Interação/navegação:** scrim (`onclick=closeSheet()`) fecha; `salvar()` fecha a folha e dispara toast `Localidade criada` (não navega).
- ⚠ **Inconsistência a reconciliar:** o bottom sheet do app **não edita** localidade existente, **não captura ponto no mapa** nem **vincula produtores** — recursos que a web já tem (5b). Portar para o app.

#### 5b. Web (referência) — Modal de localidade (criar + editar + mapa + produtores)
- **Propósito:** criar **ou editar** uma localidade, com ponto no mapa e a lista de produtores vinculados.
- **Design system:** `.scrim#locScrim` + `.modal.modal-lg#locModal` (`role="dialog"`/`aria-modal`) com `h3#locTitle`, `.m-lead#locLead`, campos **Nome** (`#locNome`, com `.req`), **Endereço / referência** (`#locEnd`), **gatilho de mapa** (`.map-trigger#locMapBtn`) e o bloco **Produtores nesta localidade** (`#locProdList` com chips + `.add-row`).
- **Copy/dados:** modo novo → título `Nova localidade`, lead `Um ponto de parada da rota. Pode ter um ou vários produtores.`, botão `Salvar localidade`. Modo edição → título `Editar localidade`, lead `Edite os dados, ajuste o ponto no mapa e gerencie os produtores vinculados.`, botão `Salvar alterações`.
- **Mapa em tela cheia (`#mapFs`):** `abrirMapa()` abre o canvas com pino central; arrastar faz pan e `captura()` grava `#locLat`/`#locLng` — **a coordenada nunca é exibida**, só o estado "Localização definida no mapa" (via `setMapState`). `confirmarMapa()` / `localizarMapa()` ajustam o ponto. Na edição, o pan é **derivado de forma determinística** do nome (a localidade já "tem" ponto).
- **Vínculo produtor↔localidade:** chips em `#locProdList`; `addProdLoc()` vincula a partir do `<select>#locProdAdd` (toast `<nome> vinculado`), `removerProdLoc()` desvincula (toast `<nome> removido`). A lista de produtores disponíveis vem de `PRODUTORES` (espelho de `web/produtores.html`); produtores já vinculados saem do select (`Todos os produtores já vinculados` quando esgota). **Reflete Q4** — um produtor pertence a uma localidade.
- **Validação:** `salvarLoc()` **valida o nome** (vazio = toast `Informe o nome da localidade`, foco no campo, sem fechar); válido → fecha e toast `Localidade criada` / `Localidade atualizada`.
- **Acessibilidade:** modal com `role="dialog"`/`aria-modal`; foco vai ao `#locNome` ao abrir; `Esc` fecha o mapa (se aberto) ou o modal.

### 6. Botão Salvar
- **App:** `.btn.btn-primary.btn-block.btn-lg` (≥64px) no bottom sheet → `salvar()` → `closeSheet()` + toast `Localidade criada`.
- **Web (referência):** `#locSave` (`.btn.btn-primary`) → `salvarLoc()` (valida nome) → toast `Localidade criada` / `Localidade atualizada`.

### 7. Toast de confirmação
- **Design system:** `.toast#toast` com `.show` (auto-some em ~1,5 s).
- **Copy/dados (exemplo):** `Localidade criada`.
- **Acessibilidade:** anunciar como `aria-live="polite"`/`announceForAccessibility`.

---

## Estados
- **Padrão:** lista com 5 localidades; modal/folha fechado.
- **Criação aberta:** app = scrim + `.bsheet.open` (foco no formulário); web = `#locScrim`/`#locModal` com `.open` (foco em `#locNome`).
- **Edição (web):** modal com título `Editar localidade`, nome e produtores vinculados pré-preenchidos, mapa com ponto derivado.
- **Mapa aberto (web):** `#mapFs.open`; arrastar reposiciona o pino; `Esc` fecha só o mapa.
- **Validação:** salvar sem nome bloqueia (`Informe o nome da localidade` na web; ⚠ a reconciliar no app).
- **Criada/atualizada:** modal/folha fecha, toast aparece e some sozinho; lista permanece (no protótipo não há re-render com o novo item).

## Apresentação no painel web (admin · `web/localidades.html`)
No painel web, **Localidades** é um item próprio da navegação lateral (separado de **Produtores**) — não é uma aba de uma tela "Cadastros". A antiga `web/cadastros.html` (Produtores + Localidades em abas segmentadas) foi dividida em duas views. (O detalhe do modal de criação/edição está no **componente 5b**.)
- **Topo da view (linha única):** **busca à esquerda** (`Buscar localidade`) + botão **Nova localidade à direita**.
- **Tabela:** `.tbl.cards` com colunas `Localidade` (`.cell-id` + pino `.av.pin`) · `Produtores` (contagem) · ações; no mobile vira cartões.
- **Ação por linha:** botão **Editar** (`.btn.btn-secondary.btn-sm`) abre o modal de localidade — mesmo componente de **Nova localidade**.
- **Modal de localidade (`.modal.modal-lg`):** nome, endereço/referência, **gatilho de mapa em tela cheia** (`.map-trigger` → captura a coordenada, que nunca é exibida — só o estado "definido") e **produtores vinculados** (chips com adicionar/remover via select). É mais rico que o bottom sheet do mobile (que só captura nome + endereço).
- **Busca:** filtra as linhas no cliente (`#locBusca` sobre `#locTbody tr`), com estado vazio `Nenhuma localidade encontrada.`
- **Vínculo produtor↔localidade:** o modal lista os produtores a partir de um espelho da página de Produtores (no protótipo, lista fixa coerente com `web/produtores.html`; na implementação real, vem da mesma fonte de dados).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** o FAB e o sheet respeitam insets inferiores; no iOS, home indicator; no Android, `.plat-android` oculta `.home-indicator`.
- **Bottom sheets:** a criação é um bottom sheet nas duas plataformas; em RN usar `@gorhom/bottom-sheet` ou `Modal` com gesto de arrastar; o `.grab` corresponde à alça.
- **Alvos de toque:** ≥44px (HIG) e ≥48dp (Material) — FAB, "Voltar" (44px) e botão de salvar (64px) atendem; linhas da lista, se tornadas clicáveis, devem ter altura suficiente.
- **Mapa RN:** lista → `FlatList` com `Pressable`/`View`; FAB → `Pressable` flutuante; folha → `Modal`/`@gorhom/bottom-sheet`; campos → `TextInput`; toast → componente com `AccessibilityInfo`. Distinção: no Android o FAB segue Material (elevação/ripple), no iOS botão flutuante simples via `Platform.select`.

## Acessibilidade
- FAB com `aria-label="Nova localidade"`.
- Bottom sheet com `role="dialog"`/`aria-modal`; gerenciar foco ao abrir/fechar.
- Ícone de pino e `.grab` decorativos.
- Toast anunciado por leitor de tela.
- Foco visível por teclado (camada global em `app.css`); linguagem simples (público não-técnico).

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q4** (localidade tem 1..N produtores; cada produtor pertence a **uma** localidade; não existe rótulo de tanque comunitário/próprio), **Q16** (soft delete em tudo).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F12** montar rota: todos os produtores **ativos** da localidade entram automaticamente.
- Cadastro de produtor por localidade: [`22-produtor-novo.md`](../22-produtor-novo.md); uso da localidade em rotas: [`25-rota-editar.md`](../25-rota-editar.md).

> ⚠ **Protótipo (dado a unificar).** Esta tela e os cadastros usam as localidades *Sítio Boa Vista · Comunidade Pé de Serra · Fazenda Santa Clara · Recanto do Vale · Bairro Rural Ipê* (e `web/js/localidades.js`/`PRODUTORES` é coerente com `web/produtores.html`), enquanto a **busca global** (`web/shell.js`) e o **percurso** (`web/js/percurso-data.js`) usam *Boa Serra · Cristais · Aguanil*. São **dois universos de localidades** no protótipo — unificar a base quando houver fonte real (não corrigir o HTML agora).
