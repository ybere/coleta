# 13 · Painel (Visão geral)

**Papel:** Admin (laticínio) · **Fluxo:** Gestão · **Plataforma canônica:** **Central web** (`web/`) · **App (RN):** subconjunto essencial

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. As telas de gestão (18–29) existem **nas duas plataformas**. A **web** é a **referência do padrão compartilhado**; onde o app diverge, trata-se de **inconsistência a reconciliar** (web como referência), não de algo a descartar. São **exclusivas da web** apenas as **opções de visualização ricas**: o **percurso/mapa por heartbeat** de uma rota (componente 5) e o **mapa com todos os motoristas ao vivo** (componente 4b). As notas **(RN)** descrevem como cada componente se traduz no app.

**Implementações:**
- **Central web (implementação canônica):** `web/painel-web.html` + `web/css/painel-web.css` + `web/js/painel-web.js`. É a referência do padrão; tudo que este spec descreve em detalhe de classe/comportamento refere-se a ela, salvo quando marcado **(RN)**.
- **App RN:** `screens/13-painel.html`. ⚠ **Inconsistência a reconciliar:** o HTML atual em `screens/` diverge deste spec (layout antigo de KPI único + "Motoristas agora" + "Rotas finalizadas"); alinhar ao recorte do app descrito aqui (resumo do dia + finalizar/reabrir), mantendo o detalhe/percurso de rota como exclusivo da web.

> Hub do laticínio. Primeira linha com **três widgets de resumo** (Leite, Produtores, Pendências), cada um com ícone ao lado do nome. Abaixo, a tabela **Rotas hoje** em largura total com **todas as rotas do dia** (qualquer status), ritmo, status e **kebab de ações por status**; no cabeçalho dela, o botão **Ver no mapa** abre um popup com a **última posição de todos os motoristas ao mesmo tempo**. O painel ainda dá acesso ao **percurso por rota** (linha do tempo + mapa) e à **finalização de rota em aberto pelo laticínio**.

---

## Propósito
Dar ao **admin** a visão operacional do dia em uma única tela:
- **quanto leite entrou** e o que falta (widget Leite: coletado / entregue / estimado);
- **cobertura de produtores** (widget Produtores: coletados / estimados / zerados);
- **o que exige decisão agora** (widget Pendências: conflitos / coletas fora de rota, cada número levando à aba certa);
- **estado de todas as rotas do dia** em uma tabela única (em andamento, finalizada, reaberta), com ritmo vs. base histórica e ações por status;
- **onde estão os motoristas** (popup "Ver no mapa" com a última posição de cada um);
- **percurso detalhado** de qualquer rota (linha do tempo + mapa, com seleção sincronizada).

O admin também pode **finalizar uma rota em aberto pelo laticínio** e **reabrir** uma rota finalizada — poderes exclusivos do admin.

---

## Arquitetura da tela (painel web)

### Arquivos
- `web/painel-web.html` — marcação (chrome + widgets + tabela + modais).
- `web/css/painel-web.css` — estilos específicos do painel (widgets, kebab, popup do mapa, percurso).
- `web/js/painel-web.js` — toda a lógica: monta os widgets e a tabela a partir dos dados, kebab por status, popup do mapa, modal de percurso e finalização.
- `web/js/percurso-data.js` — **fonte de dados** (`window.PERCURSOS`): espelha o que a API entregaria por rota.
- `web/shell.js` — chrome compartilhado (sidebar recolhível, busca global/command-k, seletor de empresa). Carregado com cache-busting (`shell.js?v=Date.now()`).
- `web/app.css` — tokens e componentes globais (`.panel`, `.tbl`, `.badge`, `.btn`, `.kpi`, cores `--milk`/`--ok`/`--warn`/`--danger`…).

### Composição (de cima para baixo)
1. **Chrome** (sidebar fixa à esquerda + conteúdo à direita) — componente 1.
2. **Cabeçalho da página** — saudação + subtítulo dinâmico — componente 2.
3. **Linha de widgets** (`.wgrid`, 3 colunas): Leite · Produtores · Pendências — componente 3.
4. **Tabela "Rotas hoje"** em largura total, com botão "Ver no mapa" no cabeçalho — componente 4 (+ popup 4b).
5. **Modais** (fora do fluxo): finalizar (`#finModal`), percurso (`#pcModal`), mapa de todos (`#mapModal`), menu kebab (`#rowMenu`), toast (`#toast`).

### Renderização (data-driven)
- `painel-web.js` lê `window.PERCURSOS` numa ordem fixa `ORDER = ['rota-sul','rota-norte','rota-sexta-leste']`.
- `window.renderPainel()` (chamado no boot e após mudanças de estado) executa `renderWidgets()` + `renderSub()` + `renderTabela()`. Os mesmos dados alimentam widgets, tabela e popup do mapa, garantindo **coerência total** entre eles.
- Funções de cálculo reaproveitadas: `stats(p)` (litros, produtores X/Y, parada atual) e `ritmo(p)` (média entre paradas vs. `ritmoBase`).

---

## Navegação (de / para)

### Sidebar (web) — `.nav .nav-item`
`Visão geral` → `painel-web.html` (ativa) · `Pendências` → `pendencias.html` (com `.ni-badge`) · `Rotas` → `rotas.html` · `Produtores` → `produtores.html` · `Localidades` → `localidades.html` · `Equipe` → `equipe.html` · `Biblioteca` → `biblioteca.html`. Rodapé com **seletor de empresa** (`.tb-company`) e **perfil** do usuário (`.sf`).

### A partir dos widgets / tabela
- Widget **Pendências**: `Conflitos` → `pendencias.html?tab=conf`; `Fora de rota` → `pendencias.html?tab=av`.
- Tabela **Rotas hoje** (kebab): `Abrir detalhe da rota` → `rota-detalhe.html?rota=<slug>` (mapa de slug em `DETALHE`); `Ver percurso` → modal de percurso (componente 5); modal de percurso → rodapé `Abrir detalhe da rota →` (`rota-detalhe.html?rota=…`).
- Botão **Ver no mapa** → abre `#mapModal` (popup, sem navegar).

### Ações na própria tela (sem navegar)
- **Kebab ⋮ por rota** em "Rotas hoje": `Ver percurso`, `Abrir detalhe`, `Finalizar pelo laticínio` (andamento/reaberta), `Reabrir rota` (finalizada), `Confirmar entrega no laticínio` (entrega pendente).
- **Finalizar pelo laticínio** da rota ao vivo abre o modal `#finModal`; confirmar re-renderiza a tabela e dispara toast.
- **Ver no mapa** abre `#mapModal`; hover/foco num pino mostra o cartão da rota.

### (RN) equivalências de navegação
No app: `.role-pill` (cabeçalho) → `14-conta.html`; alertas de pendência → `26-conflitos.html` / `27-avulsa.html`; rota → `29-rota-detalhe.html`; abas da `.tabbar` → `03-inicio.html`, `04-rota.html`, `11-historico.html`. Gestão via `.link-row` → `18-usuarios.html`, `21-produtores.html`, `23-localidades.html`, `24-rotas.html`, `28-biblioteca.html`. **Exclusivo da web:** o **percurso/mapa por heartbeat** (componente 5) e o **mapa com todos os motoristas** (componente 4b) — no app, finalizar/reabrir e confirmar entrega acontecem em sheets, sem essas visualizações de mapa.

---

## Componentes

### 1. Chrome do painel web — sidebar + seletor de empresa + perfil
- **Propósito:** navegação persistente e identificação da empresa/conta ativa.
- **Design system:** `.shell` > `.side` (`.brand` com logo+nome; `.nav` com `.nav-item`/`.ni-ic`/`.ni-badge`; `.side-foot`); `.side-scrim` + `.nav-burger` (`#burger`) para abrir/fechar no mobile. Conteúdo em `.main` > `.content`.
- **Seletor de empresa:** `.tb-company` (`.dot2` + nome + chevron) abre `.menu` "Trocar de empresa" com as opções (`Laticínio Boa Serra` · `Cooperativa Vale Verde`). **Só aparece quando há mais de uma empresa** disponível.
- **Perfil:** `.sf` (`.av` iniciais + `.sf-t` nome + `.sf-s` papel) — ex.: `Antônio Silva` · `Admin · Boa Serra`.
- **Comportamento:** recolher/expandir sidebar, busca global (command-k) e troca de empresa são dirigidos por `shell.js`.
- **Acessibilidade:** `.nav-item` ativo marcado; alvos de toque adequados; `#burger` com `aria-label`.
- **(RN):** vira `.appbar`/`.ab-titles`/`.ab-kicker` + `.role-pill` (com `.dot2` e chevron) à direita → `14-conta.html`. A navegação lateral vira a `.tabbar` (componente 9) + telas de Gestão.

### 2. Cabeçalho da página — saudação + subtítulo dinâmico
- **Design system:** `.page-head` com `<h1>` e `.ph-sub` (`#phSub`).
- **Copy/dados:** título fixo `Bom dia, Boa Serra`; subtítulo **gerado por `renderSub()`** a partir das rotas: `Resumo da operação de hoje · 3 rotas · 1 em campo · 1 finalizada · 1 reaberta` (contagens de `andamento`/`finalizada`/`reaberta`).
- **Acessibilidade:** hierarquia clara `h1` + descrição; linguagem direta.

### 3. Widgets de resumo — Leite, Produtores e Pendências
- **Propósito:** três cartões-âncora do dia na primeira linha, cada um com **ícone ao lado do nome** indicando o tema. Substituem a antiga fila de 4 KPIs (`Recebido hoje`, `Rotas`, `Produtores`, `Pendências`) e o antigo painel lateral "Precisa de você". A primeira linha **não** repete rotas (a tabela "Rotas hoje" vem logo abaixo).
- **Design system:** `.wgrid` (`grid-template-columns:repeat(3,1fr)`) com `.wcard`; cabeçalho `.wcard-h` = `.wi` (ícone) + `<h2>` + `.wc-meta` (legenda à direita). Corpo `.wstats` (3 colunas; `.cols-2` quando há 2 números) com `.wstat` > `.ws-v num` (+ `<small>` para unidade) / `.ws-l` (rótulo). Separador `border-left` entre stats.
- **Origem dos números:** `renderWidgets()` **soma das rotas** (`PERCURSOS` via `stats`), garantindo coerência com a tabela; alguns valores de previsão são fixos no protótipo (ver "Dados").
- **Leite** (ícone gota, `.wi.milk`) — **fundo branco** (`.wcard.milk` neutralizado para `--surface`):
  - `Coletado` = soma do leite captado hoje (ex.: **3.133 L**), em `--milk-deep`;
  - `Entregue` = soma das rotas com **entrega confirmada** no laticínio — F14 (ex.: **1.420 L**);
  - `Estimado` = previsão do dia (protótipo: **3.700 L**).
  - O dourado-leite (`--milk`/`--milk-deep`) é o único destaque, reservado a litros.
- **Produtores** (ícone pessoas, `.wi.prod`):
  - `Coletados` = produtores já registrados (ex.: **32**);
  - `Estimados` = esperados no dia (ex.: **42**);
  - `Zerados` = produtores que **registraram 0 L** (`.wstat.warn`, **sem link**, ex.: **1**) — ou seja, o lado "registrado 0" de [F3](../04-views-e-fluxos.md). O lado *não registrado / sem coleta* não é mais um número próprio (era a antiga métrica "N sem coleta"): hoje fica **implícito** na diferença `Estimados − Coletados`.
- **Pendências** (ícone triângulo de alerta, `.wi.alert`; `.wstats.cols-2`) — números **acionáveis**, substituem o painel "Precisa de você":
  - `Conflitos` (`.wstat.danger`, ex.: **3**) → `pendencias.html?tab=conf`;
  - `Fora de rota` (avulsas; `.wstat.warn`, ex.: **3**) → `pendencias.html?tab=av`.
  - Cada número é um `<a>` que leva à **aba correspondente** de Pendências. Suporte a `?tab=` foi adicionado em `pendencias.js` (lê `conf`/`av` da URL e chama `mostrar()`).
- **Acessibilidade:** números com `tabular-nums` (`.num`); links com hover sublinhado em `.ws-l`; manter contraste ≥3:1 para texto grande dourado.
- **(RN):** os três cartões podem virar uma faixa de KPIs/`View`s; o widget Pendências volta a ser a lista `.alert.danger`/`.alert.warn` "Precisa de você" (componente 6-RN).

### 4. Rotas hoje — tabela única de todas as rotas do dia
- **Propósito:** uma tabela com **todas as rotas do dia, independentemente do status** (em andamento, finalizada, reaberta), com ritmo, status e ações por rota. Ocupa **toda a largura** (não há mais coluna lateral).
- **Design system:** `.panel` `Rotas hoje` (largura total). Cabeçalho `.panel-h` = `<h2>` + `.badge` "ao vivo" + (à direita, `margin-left:auto`) botão `Ver no mapa` (`.btn.btn-secondary.btn-sm` → `abrirMapaTodos()`, componente 4b). Corpo `table.tbl.cards` com `<tbody id="rotasHojeBody">` **preenchido por `renderTabela()`** na ordem `ORDER`.
- **Colunas:** **Rota** (`.t-strong`) · **Motorista** (`.cell-id` com `.pp` de iniciais coloridas) · **Progresso** (`.prog` barra + `X/Y` produtores) · **Ritmo** · **Status** · **Atualizado** + coluna de ações (cabeçalho em branco).
- **Coluna Status:** `.badge` por estado — `Em andamento` (`.warn`), `Finalizada` (`.ok`), `Reaberta` (`.danger`).
- **Coluna Atualizado (só tempo):** mostra **apenas tempo** — `há N min` (heartbeat) para rota em campo; **horário da última parada** (ex.: `08:35`) para finalizada/reaberta. O status saiu desta coluna e virou coluna própria.
- **Ritmo:** tempo médio entre paradas vs. **base histórica da rota** (`ritmoBase`, série da API) — `No horário` (`.ok`) ou `+N min/parada` (`.warn`) com `title` detalhando média/base; rota não-ativa mostra `concluída` (`.badge` neutra).
- **Ações (kebab ⋮):** botão `.iact` (`aria-haspopup="menu"`) que abre `#rowMenu` (`.rm-item`, ícone + nome). A lista **varia pelo status** (`abrirMenuRota(slug)`):
  - **Sempre:** `Ver percurso` (componente 5) e `Abrir detalhe da rota` (`rota-detalhe.html?rota=<slug>`).
  - **Em andamento / Reaberta:** `Finalizar pelo laticínio` — na rota ao vivo (`rota-sul`) abre o modal `#finModal` (componente 7); nas demais, toast de protótipo.
  - **Finalizada:** `Reabrir rota` (toast de protótipo).
  - **Entrega pendente (F14):** `Confirmar entrega no laticínio` (toast de protótipo).
  - O `#rowMenu` é posicionado junto ao botão e fecha em clique fora / scroll / resize / `Esc`.
- **Substitui:** a antiga seção "Motoristas agora" **e** o painel "Rotas finalizadas" — as finalizadas/reabertas agora vivem nesta mesma tabela (evita duplicação). Histórico completo continua em `rotas.html` / `11-historico.html`.
- **Acessibilidade:** `.pp` com texto branco sobre cor sólida; kebab é `<button>`; tabela vira cartões em telas estreitas (`.tbl.cards` + `data-label`).
- **Regra de domínio:** heartbeat de presença/posição — [Q3.2](../02-arquitetura-e-dominio.md); finalizar/reabrir — [F5](../04-views-e-fluxos.md), [§3.3](../03-refinamentos.md); entrega — [F14](../04-views-e-fluxos.md).

### 4b. Ver no mapa — popup com todos os motoristas ao mesmo tempo
- **Propósito:** ver a **última posição informada de todos os motoristas ao mesmo tempo** num só mapa, sem entrar rota a rota.
- **Gatilho:** botão `Ver no mapa` no cabeçalho de "Rotas hoje" (`abrirMapaTodos()`). Não há mais widget/teaser de mapa na lateral.
- **Design system:** modal `#mapModal` (`.modal.modal-xl`) com cabeçalho `.pc-head` ("Motoristas agora" + badge "ao vivo" + `.pc-x` fechar) e `.allmap-wrap` > `.allmap` (mapa esquemático SVG, viewBox `0 0 100 70`). Pins `.am-pin` representados pelas **iniciais do motorista** (cor da rota); `.live` pulsa (rota em campo), `.done` fica esmaecido (finalizada/reaberta). `.pc-legend` explica "Motorista em campo" / "Rota finalizada".
- **Interação:** em **hover/foco** de um pino, o cartão `.allmap-card` mostra as infos da rota — motorista, rota, progresso `X/Y produtores`, litros coletados, ritmo, atualizado e badge de status — **espelhando** a tabela "Rotas hoje". O cartão segue o cursor e fica contido na área do mapa.
- **Origem dos dados:** `PERCURSOS[*].driver` (última posição por heartbeat) + `stats`/`ritmo`.
- **Acessibilidade:** pinos são `role="button"` com `tabindex`; cartão de hover é decorativo — a informação textual também vive na tabela.
- **(RN):** equivale a uma tela/sheet de mapa nativo (`react-native-maps`) com marcadores por motorista e callout ao tocar.

### 5. Percurso do motorista — linha do tempo + mapa (heartbeat)
- **Propósito:** o passo a passo de uma rota (ao vivo ou finalizada): **onde o motorista está**, **localidades já visitadas**, **litros por localidade** e **até agora**.
- **Gatilho:** ação `Ver percurso` no kebab de "Rotas hoje" (`abrirPercurso(slug)`), abrindo `#pcModal` (`.modal.modal-xl`).
- **Origem dos dados:** posições por **heartbeat** ([Q3.2](../02-arquitetura-e-dominio.md)); litros por localidade e horários vêm da coleta.
- **Hierarquia:**
  1. **Cabeçalho (`.pc-head`):** avatar+motorista, `Percurso · <rota>`, badges de status (`ao vivo · há N min` / `finalizada` / `reaberta`) + entrega quando houver, e 4 indicadores `.pc-kpi` — litros, produtores X/Y, parada atual X de N e **ritmo** (média vs. base).
  2. **Mapa esquemático (`.pc-map`):** rota planejada (tracejada `.pc-planned`) + **trilha capturada** (`.pc-trail`) + pins por estado (`.pc-pin.done/.current/.todo`) + posição atual do motorista ao vivo (`.pc-driver`).
  3. **Linha do tempo (`.pc-timeline`):** paradas em **ordem real de visita** — hora, localidade, litros, produtores X/Y e status.
- **Interação:** seleção **sincronizada** mapa ⇄ linha do tempo; rodapé `.pc-foot` leva a `rota-detalhe.html?rota=…` (mapa `DETALHE`) para corrigir/reabrir.
- **Regra de domínio:** heartbeat [Q3.2](../02-arquitetura-e-dominio.md); **ritmo** = média entre paradas sobre a série histórica; **entrega** [F14](../04-views-e-fluxos.md).
- **(RN):** mapa nativo (`react-native-maps`) + `FlatList` da linha do tempo, aberto a partir da lista de motoristas.

### 6. Gestão — acessos administrativos
- **Web:** os cadastros/ferramentas ficam na **sidebar** (componente 1): Pendências, Rotas, Produtores, Localidades, Equipe, Biblioteca. Não há mais a lista `.link-row` no corpo da página. **Toda a gestão pesada é web** (decisão de recorte — ver topo).
- **(RN):** `.section-label` `Gestão` + `.list-group` com `.link-row` (`.lr-ic`/`.lr-m`>`.lr-t`/`.lr-s`/`.lr-go`): `Usuários` "Motoristas e admins" → `18-usuarios.html`; `Produtores` "42 ativos" → `21-produtores.html`; `Localidades` "5 paradas" → `23-localidades.html`; `Rotas` "4 modelos por dia" → `24-rotas.html`; `Biblioteca de vídeos` "5 vídeos" → `28-biblioteca.html`. (Os cadastros existem no app e na web; só as visualizações de percurso/mapa ficam web-only.)

### 7. Modal — finalizar rota em aberto pelo laticínio
- **Propósito:** guarda ativa antes de o laticínio fechar uma rota ainda em andamento.
- **Design system (web):** `.scrim` (`#finScrim`) + `.modal` (`#finModal`, `role="dialog"` `aria-modal="true"`) com `h3`, `.m-lead` e `.m-actions` (`.btn.btn-secondary` Cancelar / `.btn.btn-primary` Finalizar mesmo assim).
- **Copy/dados:** título `Finalizar a rota de Antônio?` · lead `A Rota Terça · Sul está em andamento (4 de 14 produtores). Finalizar pelo laticínio fecha a rota com o que já foi coletado. Você pode reabri-la depois, se precisar.` · ações `Cancelar` / `Finalizar mesmo assim`.
- **Interação:** o kebab da rota ao vivo chama `abrirFinal(slug)`; `fecharFinal()` no scrim/Cancelar/`Esc`; `confirmarFinalAdmin()` → marca `PERCURSOS[slug].status='finalizada'` (e `updatedMin=0`), **re-renderiza o painel** (`renderPainel()` — a linha passa a Status `Finalizada`, Atualizado vira horário, kebab troca para `Reabrir`) e dispara o toast.
- **Regra de domínio:** admin também finaliza — [F5](../04-views-e-fluxos.md), [Q19](../02-arquitetura-e-dominio.md).
- **(RN):** `.bsheet-scrim`/`.bsheet` (bottom sheet) com `.grab`, `.bs-ic` (warn), `.bs-lead`, `.bs-actions`; `Modal` + `@gorhom/bottom-sheet`.

### 8. Toast de confirmação
- **Design system:** `.toast` (`#toast`), classe `.show` por ~1,9 s (helper `window.toast`).
- **Copy (exemplos):** `Rota finalizada pelo laticínio` · `Rota reaberta (protótipo)` · `Entrega confirmada (protótipo)`.

### 9. (RN) Tab bar — com gating de papel
- **Design system:** `.tabbar` com `.tab` (Início → `03-inicio.html`, Rota → `04-rota.html`, Histórico → `11-historico.html`) e `.tab.active` Painel → `13-painel.html`.
- **Regra de domínio/plataforma:** a aba **Painel** só existe para admin; some quando `localStorage.coleta.papel === 'motorista'` — [Q9](../02-arquitetura-e-dominio.md). No web, esse papel-gating equivale a exibir/ocultar os itens de sidebar de admin.

---

## Estados
- **Padrão (manhã, operação em curso):** 3 widgets preenchidos (somados das rotas) + tabela "Rotas hoje" com as 3 rotas + subtítulo dinâmico.
- **Rota em campo:** Status `Em andamento` (`.warn`), Atualizado `há N min`, Ritmo ao vivo; kebab com `Finalizar pelo laticínio`.
- **Rota finalizada:** Status `Finalizada` (`.ok`), Atualizado = horário da última parada, Ritmo `concluída`; kebab com `Reabrir rota` (+ `Confirmar entrega` se pendente).
- **Rota reaberta:** Status `Reaberta` (`.danger`); kebab com `Finalizar pelo laticínio`.
- **Finalização pelo laticínio (após confirmar):** a linha re-renderiza para `Finalizada`, toast aparece, widgets de Leite/Produtores se ajustam.
- **Popup do mapa:** pinos `.live` pulsando (em campo) e `.done` esmaecidos (finalizadas); cartão no hover.
- **Sem pendências (variação):** widget Pendências pode mostrar `0`/`0`; no app RN, a lista "Precisa de você" fica vazia/oculta.

## Dados / modelo (`web/js/percurso-data.js`)
`window.PERCURSOS` (uma entrada por rota; chaves usadas: `rota-sul`, `rota-norte`, `rota-sexta-leste`):
- `rota`, `motorista`, `ini`, `cor` — identidade visual (iniciais + cor da rota).
- `status` — `andamento` | `finalizada` | `reaberta`.
- `updatedMin` — minutos desde o último heartbeat (rota ao vivo).
- `ritmoBase` — média histórica de min entre paradas (base de comparação do ritmo).
- `driver` `{x,y}` — última posição conhecida (mapa esquemático 0–100 / 0–70).
- `trail[]` — posições capturadas por heartbeat.
- `stops[]` — paradas em **ordem real**: `loc`, `x/y`, `arr` (hora), `litros`, `prods [feitos,total]`, `status` (`done`/`current`/`todo`).
- `entrega` `{status: 'entregue'|'pendente'}` — confirmação **opcional** de entrega física no laticínio (F14), separada de finalizar e de sincronizar.

**Valores derivados no painel** (`renderWidgets`): Leite `Coletado` = Σ litros; `Entregue` = Σ litros das rotas com `entrega.status==='entregue'`; `Estimado` = fixo 3.700 L (protótipo). Produtores `Coletados` = Σ produtores feitos; `Estimados` = Σ produtores totais; `Zerados` = 1 (protótipo). Pendências `Conflitos`/`Fora de rota` = 3/3 (espelham as abas de `pendencias.html`).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `[data-statusbar]` por `js/chrome.js` a partir de `data-platform` (`ios`) ou `?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.home-indicator` no iOS; no Android `.plat-android` oculta o indicador e usa insets do sistema.
- **Papel-gating:** aba/itens **Painel** somem quando `localStorage.coleta.papel === 'motorista'`. Em RN, ler de `AsyncStorage` e condicionar navegação — o mesmo usuário pode ser admin e motorista ([Q9](../02-arquitetura-e-dominio.md)).
- **Tabela → lista:** a tabela "Rotas hoje" em RN vira `FlatList` de cartões de rota com o mesmo conjunto de dados e o kebab como `ActionSheet`.
- **Modais/sheets:** `Modal` + `@gorhom/bottom-sheet` (finalizar), mapa nativo (popup de motoristas e percurso).
- **Alvos de toque:** ≥44px (iOS) / ≥48dp (Android).

## Acessibilidade
- Tabela "Rotas hoje" é a **fonte textual**; mapa SVG (popup e percurso) é complementar/decorativo (`aria-hidden` nos elementos puramente visuais).
- Widget Pendências usa links com rótulo explícito (`Conflitos`/`Fora de rota`) levando à aba certa.
- Modais com `role="dialog"`/`aria-modal`; fechamento por `Esc`; foco visível por teclado (camada global `app.css`); `prefers-reduced-motion` respeitado (pulsos do mapa desligam).
- Kebab é `<button>` com `aria-haspopup="menu"`; itens com `role="menuitem"`.
- Linguagem direta para público operacional; números com `tabular-nums`.

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q3.2** heartbeat, **Q9** papéis admin/motorista (mesmo usuário), **Q19** fim do dia, **Q20** conflito.
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.1** admin corrige pós-finalização, **§3.3** reabrir rota.
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F5** admin também finaliza, **F9** conflito por produtor, **F12** coleta avulsa/montar rota, **F14** entrega no laticínio, **F3** produtores sem coleta × registrado 0.
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C3** correção × conflito.
