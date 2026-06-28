# 24 · Rotas

**Papel:** Admin (laticínio) · **Fluxo:** Gestão (cadastros) · **Plataforma canônica:** **Central web** (`web/`) · **App (RN):** mesma lista, layout de cartões

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. A lista de rotas existe **nas duas plataformas**. A **web** é a **referência do padrão compartilhado**; onde o app diverge, trata-se de **inconsistência a reconciliar** (web como referência), não de algo a descartar. Esta tela não tem visualizações ricas exclusivas da web (essas são o percurso/mapa por heartbeat e o mapa de todos os motoristas, ambos na tela 13).

**Implementações:**
- **Central web (implementação canônica):** `web/rotas.html` + `web/css/rotas.css` + `web/js/rotas.js`. Tabela `Rotas ativas` com kebab de ações por linha; é a referência do padrão.
- **App RN:** `screens/24-rotas.html` (+ `js/chrome.js`). Lista de `.rcard` (cartões) com selo `Qualidade`, FAB `Nova rota`.

> Lista os **modelos de rota** (uma por dia da semana) com motorista e contagem de localidades/produtores. O **app** ainda exibe o selo `Qualidade` (indica que a rota tem exame ligado) e abre o **editor** (`25-rota-editar.html`) a partir do cartão/FAB. A **web** abre o **detalhe** (`rota-detalhe.html`), com a edição num modal interno, e (hoje) exibe uma coluna **Status atual** por rota — ver tensões em "Achados / inconsistências".

---

## Propósito
Mostrar os **modelos de rota** cadastrados — cada rota é associada a um **dia da semana**, um **motorista** e um conjunto de **localidades**. O selo "Qualidade" aparece nas rotas com exame de qualidade configurado. Cada cartão/linha abre a edição da rota; o FAB / botão `Nova rota` cria uma nova.

> **A lista de rotas é de MODELOS, não de execução do dia.** Uma rota é um template recorrente por dia da semana; o **estado de execução** de uma rota num dia específico (em andamento, finalizada, reaberta) pertence ao **Painel** (tela 13, "Rotas hoje") e ao detalhe da coleta, não à lista de cadastros. Ver "Achados / inconsistências".

## Navegação (de / para)

### App RN (`screens/24-rotas.html`)
- **Chega de:** `13-painel.html` (painel do admin) — botão "Voltar" retorna a ele.
- **Vai para:**
  - `13-painel.html` — botão "Voltar" (app bar).
  - `25-rota-editar.html` — cada cartão de rota (`.rcard`) e o FAB "Nova rota".

### Central web (`web/rotas.html`)
- **Chega de:** sidebar (item `Rotas`) — navegação persistente, sem botão "Voltar".
- **Vai para:**
  - `rota-detalhe.html?rota=<slug>` — clique na linha (`.rota-row` → `abrirRota(slug)`) e ação `Ver detalhes` do kebab. A **edição da rota é o modal `#edModal` dentro de `rota-detalhe.html`** (botão `Editar rota`).
  - `rota-detalhe.html?nova=1` — botão `Nova rota` (abre o detalhe já com o modal de edição em modo de criação).
  - `historico.html` — botão `Ver histórico` (cabeçalho) e `historico.html?rota=<slug>` (ação `Ver histórico` do kebab).
- **Ações na própria tela (kebab `#rowMenu`, sem navegar):** `Ver detalhes`, `Ver histórico` e — conforme o status — `Finalizar pelo laticínio` (Em andamento/Reaberta) ou `Reabrir rota` (Finalizada), ambas com toast de protótipo.

> ⚠ **Inconsistência a reconciliar (navegação):** app/doc abrem o **editor** (`25-rota-editar.html`) direto; a web abre o **detalhe** (`rota-detalhe.html`), e a edição vive num modal interno. Os destinos divergem mas são complementares: na web, o "editor da tela 25" corresponde ao modal `#edModal` de `rota-detalhe.html`. Reconciliar como **um** fluxo de edição compartilhado (web como referência).

---

## Componentes

### 1. Chrome / App bar — identificação da seção
- **Propósito:** identificar a seção e situar a navegação.
- **Web:** chrome compartilhado (`shell.js`) — sidebar com item `Rotas` ativo, seletor de empresa e perfil. Não há botão "Voltar"; a navegação é persistente.
- **(RN):** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"` → `13-painel.html`), `.ab-titles`, `.ab-kicker` `Cadastros` + `<h1>Rotas</h1>`.

### 2. Cabeçalho / contagem
- **Web:** cabeçalho da tabela `.panel-h` = `<h2>Rotas ativas</h2>` + `.badge` `4 ativas`; `.ph-actions` no topo com `Ver histórico` (secundário) e `Nova rota` (primário).
- **(RN):** `.section-label` `4 rotas ativas` acima da lista.

### 3. Lista de rotas (modelos)
- **Propósito:** apresentar cada modelo de rota com seus metadados e abrir a edição/detalhe.
- **Web (tabela):** `table.tbl.cards` com colunas **Rota** (`.cell-id` = `.av` iniciais + `.rt-day` dia + `.rt-name` nome) · **Motorista** · **Localidades** (`.num`) · **Status atual** (`.badge`) · ações (kebab). Linha inteira é clicável (`.rota-row` `tabindex="0"`, Enter/Espaço aciona). ⚠ ver achado sobre a coluna **Status atual** e a **ausência do indicador de Qualidade** abaixo.
- **(RN, cartões):** `.rcard` (link `<a>`) > `.rt-top` (`.rt-day` mono uppercase em `--brand` + `.chip.ok` opcional `Qualidade` com `.dot`), `h3` (display, nome da rota), `.rt-meta` (spans com `<b>`: motorista, N localidades, N produtores).
- **Copy/dados (exemplo, comum às duas plataformas):**
  - `Terça-feira` · **Rota Terça · Sul** · Motorista **Antônio (Silva)** · **5** localidades · **14** produtores · selo `Qualidade` (app)
  - `Segunda-feira` · **Rota Segunda · Norte** · Motorista **Carla (Nunes)** · **6** localidades · **16** produtores
  - `Quinta-feira` · **Rota Quinta · Oeste** · Motorista **Antônio (Silva)** · **5** localidades · **13** produtores · selo `Qualidade` (app)
  - `Sexta-feira` · **Rota Sexta · Leste** · Motorista **Carla (Nunes)** · **4** localidades · **12** produtores
- **Acessibilidade:** linha/cartão como alvo amplo; `.rt-day` em maiúsculas via CSS (preservar texto original para leitores de tela); kebab é `<button>` com `aria-haspopup="menu"`.
- **Interação/navegação:** app → `25-rota-editar.html`; web → `rota-detalhe.html?rota=<slug>` (ver Navegação).
- **Regra de domínio:** uma rota por dia da semana — ver [§3.5](../03-refinamentos.md).

### 4. Indicador de Qualidade (chip `Qualidade`)
- **Propósito:** sinalizar que a rota tem exame de qualidade ligado (config do exame por rota — [Q7](../02-arquitetura-e-dominio.md)).
- **App:** `.chip.ok` (com `.dot`, altura inline 24px), texto `Qualidade`, em `.rt-top`. Aparece só nas rotas com exame configurado; é indicador, não clicável isolado (faz parte do cartão-link).
- **Acessibilidade:** comunicado por texto (`Qualidade`), não só pela cor verde.
- ⚠ **Inconsistência a reconciliar:** o indicador de **Qualidade** existe na doc e no app (`screens/24-rotas.html`), mas **sumiu na web** (`web/rotas.html` não tem coluna/selo de qualidade). Como a web é a referência do padrão compartilhado, **a web deve reexibir o indicador de Qualidade** (coluna ou selo por linha), refletindo a mesma config de [Q7](../02-arquitetura-e-dominio.md).

### 5. Criar rota — FAB / botão `Nova rota`
- **Propósito:** criar uma nova rota.
- **App:** `.fab` (link `<a>`, ícone "+" SVG 26px, `aria-label="Nova rota"`) → `25-rota-editar.html` (editor em modo de criação).
- **Web:** botão `.btn.btn-primary` `Nova rota` em `.ph-actions` → `rota-detalhe.html?nova=1` (abre o detalhe já com o modal de edição em modo de criação).
- **Acessibilidade:** alvo ≥44px/48dp; `aria-label` no FAB.

---

## Achados / inconsistências

### Coluna "Status atual" na web — mistura modelo × execução
A **web** (`web/rotas.html`) exibe uma coluna **Status atual** por rota: `Em andamento` (`.warn`), `Finalizada` (`.ok`), `Programada` (neutra), `Reaberta` (`.danger`). Mas, por definição, esta tela lista **modelos** de rota (templates por dia da semana) — e modelo não tem status de execução.

⚠ **Ponto a reconciliar:** o **status de execução do dia** pertence ao **Painel** (tela 13, tabela "Rotas hoje") e ao detalhe da coleta, **não** à lista de cadastros. A coluna `Status atual` da web mistura o **modelo** com a **execução de uma instância**. Decisão de domínio: **a lista de rotas (tela 24) é de MODELOS**; remover/realocar o status de execução do dia para o Painel (13). Marcar a coluna `Status atual` do web como ponto a reconciliar.

### Indicador de Qualidade ausente na web
Ver componente 4: a web não exibe o selo/indicador de Qualidade que existe no app e na doc. ⚠ A web (referência) deve reexibi-lo.

### Destino de navegação divergente
Ver Navegação: app/doc → `25-rota-editar.html`; web → `rota-detalhe.html` (`?nova=1` para nova), com a edição no modal `#edModal`. Mesmo fluxo de edição, destinos diferentes — reconciliar.

---

## Estados
- **Padrão:** 4 rotas (modelos). No app, duas com chip `Qualidade`, duas sem; na web, tabela com coluna `Status atual` (ver achado).
- **Com qualidade × sem qualidade:** o chip `.chip.ok` aparece só nas rotas com exame configurado (app; **faltando na web** — reconciliar).
- **`:active` (app):** cartão escurece (`--surface-2`) ao toque.
- **Menu de ações (web):** kebab `#rowMenu` aberto junto à linha; itens variam por status; fecha em clique fora / scroll / resize / `Esc`.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** FAB respeita inset inferior; no Android `.plat-android` oculta `.home-indicator`.
- **Bottom sheets:** não há nesta tela no app; o kebab da web vira `ActionSheet`/menu nativo.
- **Alvos de toque:** ≥44px (HIG) e ≥48dp (Material) — cartões (altura ampla), FAB e "Voltar" (44px) atendem.
- **Tabela (web) → lista (RN):** a tabela `Rotas ativas` da web equivale ao `FlatList` de `.rcard` do app, com o mesmo conjunto de dados; FAB → `Pressable` flutuante (Material com elevação no Android via `Platform.select`); chip `Qualidade` → `View`+`Text`; números em `.num`/tabular → `Text` com `fontVariant: ['tabular-nums']`.

## Acessibilidade
- Cartões como links com alvo grande; FAB com `aria-label="Nova rota"`.
- Chip Qualidade comunicado por texto, não só cor.
- Dia da semana legível mesmo com `text-transform` (texto original preservado).
- Foco visível por teclado (camada global em `app.css`); linguagem simples (público não-técnico).

## Regra de domínio relacionada
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.5** (rotas por dia da semana, associação e reconciliação).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q7** (qualidade opcional por rota, refletida no indicador).
- **Modelo vs. execução:** a lista (tela 24) é de **modelos**; o estado de execução do dia vive no **Painel** ([`13-painel.md`](13-painel.md), "Rotas hoje").
- Edição/criação: [`25-rota-editar.md`](25-rota-editar.md) (no app) / modal `#edModal` de `rota-detalhe.html` (na web).
