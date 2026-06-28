# 29 · Detalhe da rota

**Papel:** Admin (laticínio) · **Fluxo:** Gestão (detalhe de rota) · **Plataforma canônica:** **Central web** (`web/`) · **App (RN):** subconjunto de correção

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. O detalhe de rota existe **nas duas plataformas**, e a **web** é a **referência do padrão compartilhado**. São **exclusivas da web** as **visualizações ricas e a gestão completa do detalhe**: o painel **"O que mudou nesta rota"** (histórico de mudanças de composição), as **ações de status** (Reabrir/Finalizar pelo laticínio), o **banner de instância** (qual coleta está em tela + acesso às coletas anteriores) e o cartão **Localidades/Exame de qualidade** do modelo da rota. (A visualização de **percurso/mapa por heartbeat** de uma rota também é exclusiva da web — vive na tela #13, componente 5.) O app traz hoje o **subconjunto de correção pós-finalização** (lista de produtores + folha de correção). As notas **(RN)** descrevem como cada componente se traduz no app.

**Implementações:**
- **Central web (implementação canônica):** `web/rota-detalhe.html` + `web/css/rota-detalhe.css` + `web/js/rota-detalhe.js`. É a referência do padrão; tudo descrito em detalhe de classe/comportamento refere-se a ela, salvo quando marcado **(RN)**. Dados do modelo das rotas (e do changelog) vivem em `web/js/rota-detalhe.js` (`ROTAS`). A web separa o **modelo da rota** (localidades, motorista, exame — vale para todas as coletas) da **coleta de uma data** (a instância, com os litros), e comunica essa distinção no banner de instância e no painel "O que mudou".
- **App RN:** `screens/29-rota-detalhe.html`. Subconjunto focado na **correção pós-finalização** pelo laticínio.

> Detalhe de uma rota e da sua coleta. O laticínio (admin) pode corrigir o valor de um produtor mesmo com a rota fechada — a correção fica registrada com origem "laticínio", pode ser 0, e substitui o valor do motorista; produtores não registrados podem ser lançados. Na web, o admin também **reabre/finaliza** a rota, vê **o que mudou na composição** e navega entre **coletas de datas diferentes**.

---

## Propósito
Mostrar a prestação de contas de uma coleta da rota e permitir a **correção pós-finalização pelo laticínio**: ajustar o valor de cada produtor (inclusive lançar quem ficou "não registrado"). A correção é editada numa folha (app) / modal (web) com um campo numérico grande, **pode ser 0** (registra a coleta como 0 L; "excluir" = substituir por 0, ver [§3.3](../03-refinamentos.md)), o **motorista não é notificado**, fica no histórico da rota com **origem: laticínio**, e **recalcula o total** ao salvar.

Na **web** (canônica) o detalhe vai além da correção: separa o **modelo da rota** (localidades, motorista, exame de qualidade — vale para todas as coletas) da **coleta de uma data** (a instância, com os litros); permite **finalizar/reabrir** a coleta pelo laticínio; navega entre **coletas de datas diferentes** (banner de instância) e mostra **o que mudou na composição** da rota ("O que mudou nesta rota", sem expor número de versão — #26). Estado documentado conforme os arquivos atuais (ver observação).

## Navegação (de / para)
- **Chega de:**
  - **Web:** `rotas.html` (lista de rotas), `painel-web.html` (kebab → "Abrir detalhe da rota"), `historico.html` (coleta anterior, via `?iso=`). O detalhe lê `?rota=<slug>` (`ROTAS` em `rota-detalhe.js`; padrão `terca-sul`).
  - **App (RN):** `13-painel.html` (alvo da seta "Voltar" no app).
- **Vai para:**
  - **"Voltar"** — ⚠ **Inconsistência a reconciliar:** o destino diverge entre plataformas. **App:** seta "Voltar" → `13-painel.html`. **Web:** `.back-link` → `rotas.html`. (A web parte da lista de Rotas; o app parte do Painel.)
  - **Web:** `historico.html?rota=<slug>` (botão "Coletas anteriores" e link do banner); editar rota, corrigir valor e mudar status ficam em modais (sem navegar).
  - **Correção:** salvar/cancelar apenas fecha a folha/modal e atualiza a tela in-place (toast) — não há navegação de saída pela correção, em nenhuma das plataformas.

---

## Componentes

### 1. Cabeçalho da página — voltar + identidade da rota
- **Propósito:** identificar a rota e a coleta em tela e voltar.
- **Design system (web):** `.back-link` (seta + "Rotas") + `.page-head` com `.rt-day` (`#rtDia`, ex.: `Terça-feira`), `<h1>` (`#rtNome`) e `.ph-sub` (`#rtSub`, motorista). À direita, `.ph-actions` (`#rotaActions`) — botões de ação por status (componente 8).
- **Copy/dados (exemplo, web):** dia `Terça-feira` · título `Rota Terça · Sul` · sub `Antônio Silva · motorista`. Tudo vem de `ROTAS[slug]` e é montado por `renderHeader()`.
- **Acessibilidade:** hierarquia `h1` + descrição; `.back-link`/`.ab-back` com alvo adequado; foco visível (global).
- **Interação/navegação:** ⚠ **Inconsistência a reconciliar:** **web** → `.back-link` aponta para `rotas.html`; **app** → seta "Voltar" (`.ab-back`, 44px, `aria-label="Voltar"`) aponta para `13-painel.html`.
- **(RN):** vira `.appbar`/`.ab-back`/`.ab-titles`/`.ab-kicker`/`.appbar h1` — kicker `Rota Norte · finalizada · 16 jun` · título `Detalhe da rota`.

### 2. Cabeçalho da coleta (total + meta) + KPIs (web)
- **Propósito:** dar o total da coleta e a identificação do motorista/rota.
- **Design system (web):** linha de `.kpis` no topo (Coletado/Parcial · Status da coleta · Produtores · Localidades) + dentro do painel "Coleta", bloco `.rota-hd` com `.tot.num` (`#tot`, `--milk-deep`, tabular) e `.meta`. O KPI de litros (`#kTot`) e o `#tot` mostram o mesmo valor.
- **Copy/dados (exemplo):** total `1.420 L` · meta `Carla Nunes · motorista` / `16 produtores`. Rótulo do KPI é `Coletado` quando a coleta está fechada (finalizada/reaberta) e `Parcial` quando em andamento; meta `N de M produtores com valor`.
- **Acessibilidade:** total/litros em tabular-nums; dourado-leite reservado a totais.
- **Interação/navegação:** atualizado por `recalc()` ao salvar uma correção.
- ⚠ **Inconsistência a reconciliar — cálculo do total:** **web** soma apenas as **linhas listadas** com valor (`recalc()` percorre `#prodBody .prow`, ignora `data-naoreg`), ou seja, o total reflete os produtores em tela; **app** parte de uma **base fixa** (`1420 − (96+88+0+74)`) mantendo os demais produtores como base ilustrativa. Os dois caminhos divergem quando a rota tem mais produtores do que os listados — a ser reconciliado (a base real deve vir da API).

### 3. Aviso de correção do laticínio (contexto)
- **Propósito:** explicar que correção é possível mesmo com a rota fechada e o que ela significa.
- **Design system:** bloco local `.ctx` (fundo `--brand-wash`), `.ci` (ícone lápis), `.ct`/`.cs`.
- **Copy/dados (exemplo, app — canônico):** título `Correção do laticínio` · texto `Você pode ajustar um valor mesmo com a rota fechada. A correção fica registrada (origem: laticínio) e substitui o valor do motorista.`
- **Copy/dados (web, atual):** título `Correção do laticínio` · texto `Ajuste ou lance um valor desta coleta. A correção substitui o registro do motorista.`
- ⚠ **Protótipo:** a copy da **web** omite dois pontos que a copy do app comunica e que são **regra de domínio (§3.1)**: que a correção vale **mesmo com a rota fechada** e que ela tem **origem: laticínio** no histórico. A web deve **reforçar** essa copy (alinhar à versão do app), já que é a referência do padrão.
- **Regra de domínio:** correção pós-finalização é do laticínio, origem registrada — ver [§3.1](../03-refinamentos.md) e [C3](../05-revisao-de-consistencia.md).

### 4. Lista de produtores (rows)
- **Propósito:** prestação de contas por produtor com ação de corrigir/lançar.
- **Design system:** `.section-label` (`Produtores`) + `.row.prow` (`data-prod`/`data-val`, `data-naoreg="1"` no não registrado), `.r-lead` (iniciais), `.r-main` (`.r-title`/`.r-sub`), `.r-trail` com `.r-amount.num` (`<b class="v">`) e botão local `.r-edit` (`Corrigir`/`Lançar`). Após correção: `.prow.corr` + chip local `.corr-chip` (`Corrigido pelo laticínio`).
- **Copy/dados (exemplo):**
  - `Maria das Graças · Sítio Boa Vista` · `96 L` · botão `Corrigir`.
  - `José Pereira · Comunidade Pé de Serra` · `88 L` · botão `Corrigir`.
  - `Pedro Lima · Recanto do Vale · não registrado` · `—` · botão `Lançar` (`data-val="0"`, `data-naoreg="1"`).
  - `Tereza Andrade · Bairro Rural Ipê` · `74 L` · botão `Corrigir`.
- **Acessibilidade:** iniciais decorativas; valor em tabular-nums; não registrado mostra `—` em `--faint`.
- **Interação/navegação:** `abrir(this)` abre a folha de correção com nome e valor pré-preenchidos (campo vazio quando não registrado).

### 5. Folha de correção (bottom sheet editor)
- **Propósito:** editar/lançar o valor em litros do produtor.
- **Design system:** `.bsheet-scrim` (`#scrim`) + `.bsheet.editor` (`#sheet`, `role="dialog"` `aria-modal="true"` `aria-labelledby="edTitle"`), `.grab`, `h3` (`#edTitle`), `.bs-lead` (`#edSub`), bloco local `.big-num` (`input#edVal` `inputmode="numeric"` `aria-label="Litros"` + `.un` `L`), `.bs-hint`, `.bs-actions` com `.btn.btn-primary.btn-block.btn-lg` (Salvar) e `.btn.btn-secondary.btn-block` (Cancelar).
- **Copy/dados (exemplo):** título `Corrigir — <Nome>` ou `Lançar valor — <Nome>` · lead `Informe o valor correto em litros. Isso substitui o registro do motorista.` · hint `Pode ser 0 — registra a coleta como 0 L. O motorista não é notificado; fica no histórico da rota.` · ações `Salvar correção` / `Cancelar`.
- **Acessibilidade:** diálogo modal com rótulo; campo numérico grande com `aria-label`; foco no campo após ~250 ms; botões grandes.
- **Interação/navegação:** `salvar()` normaliza o número (não-dígitos viram 0), atualiza valor/`.v`, remove `data-naoreg`, troca o botão para `Corrigir`, marca `.prow.corr`, insere o chip `Corrigido pelo laticínio`, chama `recalc()`, fecha e mostra toast `Correção salva · <Nome>`. `Cancelar`/scrim fecham sem salvar.

### 6. Toast
- **Design system:** `.toast` (`#toast`).
- **Copy/dados (exemplo):** `Correção salva · <Nome>` · `Rota finalizada pelo laticínio` · `Rota reaberta · o motorista pode registrar de novo` · `Rota salva` (web).

### 7. (Web) Banner de instância — qual coleta está em tela
- **Propósito:** deixar explícito **qual coleta** (de qual data) está sendo vista e separar a **coleta atual** de **coletas anteriores** da mesma rota.
- **Design system:** bloco `.inst-banner` (`#instBanner`), `.ib-ic` (ícone) + `.ib-t` (`#ibT`) + `.ib-s` (`#ibS`); variante `.inst-banner.hist` quando se vê uma coleta passada.
- **Copy/dados (exemplo):**
  - **Coleta atual:** título = rótulo amigável da data (`Coleta de hoje` / `Coletado ontem` / `Coletado há N dias` / `Programada para amanhã`) · texto `Estes são os litros desta coleta. Para ver coletas de outros dias, abra as coletas anteriores.` (link → `historico.html?rota=<slug>`).
  - **Coleta anterior (`?iso=`):** título `<rótulo> · coleta anterior` · texto `Você está vendo uma coleta anterior desta rota. Ver a coleta mais recente.` (link → `rota-detalhe.html?rota=<slug>`).
- **Origem dos dados:** `renderBanner()` a partir de `inst`/`isLatest` (lê `?iso=`/`?data=`/`?status=`/`?dias=`; litros de coletas anteriores são gerados por semente determinística no protótipo).
- **Regra de domínio:** a rota é um **modelo** e cada coleta é uma **instância** de uma data — o versionamento do modelo é **invisível** (sem número/"versão"; ver #26). O banner comunica a navegação entre instâncias sem expor versão.
- **(RN):** não documentado no app atual (subconjunto de correção); equivaleria a um cabeçalho/segmento indicando a data da coleta.

### 8. (Web) Ações de status — reabrir / finalizar pelo laticínio
- **Propósito:** o laticínio (admin) muda o **status da coleta** direto do detalhe — finalizar uma rota em andamento/reaberta, ou reabrir uma finalizada.
- **Design system:** `.ph-actions` (`#rotaActions`), montado por `renderActions()`. Sempre traz **Coletas anteriores** (→ `historico.html?rota=<slug>`) e **Editar rota** (abre o modal do modelo). A ação **primária varia pelo status**:
  - **Em andamento / Reaberta:** `Finalizar pelo laticínio` (`confirmarFinalizar()`).
  - **Finalizada / Não enviada:** `Reabrir rota` (`confirmarReabrir()`).
- **Modal de confirmação:** `#confModal` (`role="dialog"`/`aria-modal`), título/lead/botão variáveis (`abrirConf()`):
  - **Finalizar** — lead `Finalizar fecha a rota com o que já foi coletado. O motorista não consegue mais adicionar coletas — só você pode corrigir depois. Dá para reabrir se precisar.`
  - **Reabrir** — lead `Reabrir libera o app do motorista para registrar e editar de novo. A rota volta para "em andamento" e fica marcada como reaberta — você pode finalizá-la outra vez depois.`
- **Interação:** confirmar chama `aplicarStatus()` (atualiza badge `#dateBadge`, KPI `#kStatus` e re-renderiza as ações) + dispara toast. Fecha por scrim/Cancelar/`Esc`.
- **Regra de domínio:** admin também finaliza/reabre — [F5](../04-views-e-fluxos.md), [§3.3](../03-refinamentos.md), [Q19](../02-arquitetura-e-dominio.md). Mantém-se coerente com a tela #13 (mesmas ações pelo kebab/modal de finalização).
- **(RN):** não documentado no app atual (subconjunto de correção); finalizar/reabrir vivem no Painel (#13) em sheets.

### 9. (Web) "O que mudou nesta rota" — histórico de composição
- **Propósito:** mostrar como a **composição do modelo** da rota mudou ao longo do tempo (localidades e produtores adicionados/removidos) e comunicar o **efeito** dessas mudanças sobre as coletas.
- **Design system:** painel `O que mudou nesta rota` com `.changelog` (`#changelog`), itens `.cl-item` = `.cl-dot` (variante por tipo: `add`/`rem`/`init`) + `.cl-m` (`.cl-t` texto + `.cl-d` data). Montado por `renderChangelog()` a partir de `ROTAS[slug].changelog`; estado vazio `Sem alterações registradas.`
- **Copy/dados (exemplo):** `Recanto do Vale foi adicionada à rota · 12 jun` · `Antônio Bezerra entrou em Comunidade Pé de Serra · 05 jun` · `Bairro Rural Alto saiu da rota · 28 mai` · `Rota criada · 20 mai`.
- **Comunicação do efeito (canônico):** a web explica o efeito do versionamento **sem expor número de versão**. No cartão de exame/localidades e no modal de edição: `As localidades, o motorista e o exame valem para toda a rota. Os litros acima são só desta coleta.` e `Adicionar ou remover localidades vale a partir de agora. As coletas que já foram feitas continuam como estavam.` Documente isso como o **comportamento canônico** de versionamento.
- **Regra de domínio:** versionamento do modelo é **invisível na UI** — nada de "versão"/número; comunica-se o **efeito** (mudanças valem a partir de agora; coletas já feitas ficam como estavam) + o **histórico "O que mudou" sem numeração**, coerente com #26.
- ⚠ **Protótipo:** este painel existe na web mas **não estava documentado**; adicionado aqui. No app atual ele **não existe** (subconjunto de correção) — a ser reconciliado se/quando o app ganhar o detalhe completo.

---

## Estados
- **Padrão:** lista de produtores com valores; não registrado mostra `—` e botão `Lançar`.
- **Editando:** folha (app) / modal (web) aberto com valor pré-preenchido (vazio se não registrado).
- **Corrigido:** linha com `.corr` + chip `Corrigido pelo laticínio`; valor atualizado; total recalculado; pode ser **0** (registra a coleta como 0 L).
- **Não registrado lançado:** ao salvar, o `—` vira número e o botão passa de `Lançar` para `Corrigir`.
- **(Web) Coleta em andamento:** KPI `Parcial`, status `Em andamento`, ação primária `Finalizar pelo laticínio`.
- **(Web) Coleta finalizada:** KPI `Coletado`, status `Finalizada`, ação primária `Reabrir rota`.
- **(Web) Coleta reaberta:** status `Reaberta`, ação primária `Finalizar pelo laticínio`.
- **(Web) Coleta anterior (`?iso=`):** banner em variante `.hist`, link para a coleta mais recente; litros gerados por semente no protótipo.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"`/`?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** a folha (`.bsheet`) ancora ao rodapé respeitando `env(safe-area-inset-bottom)`; Android sem home indicator (`.plat-android`).
- **Bottom sheet:** em RN, `Modal` + lib de sheet (ex.: `@gorhom/bottom-sheet`); o `.bsheet-scrim` vira backdrop com toque-para-fechar.
- **Alvos de toque:** ≥44px / ≥48dp — botões `Corrigir`/`Lançar`, `Salvar correção` (64px) e `Cancelar`.
- **Mapa RN:** total/labels → `Text`; lista de produtores → `FlatList`; valores `data-*` viram props/estado; folha → `Modal`+sheet; campo numérico → `TextInput` (`keyboardType="numeric"`); recálculo e marcação "corrigido" no estado do componente; toast → `Snackbar`/componente; diferenças finas via `Platform.select`.
- **Recorte web-only:** banner de instância (7), ações de status (8) e "O que mudou nesta rota" (9) **só existem na web** hoje; o app traz o subconjunto de correção. A visualização de **percurso/mapa por heartbeat** da rota é exclusiva da web e vive na tela #13 (componente 5).

## Acessibilidade
- Diálogo modal rotulado (`aria-labelledby`/`aria-modal`); campo com `aria-label="Litros"`; foco automático no campo.
- Botão "Voltar" 44px; ação primária ≥64px; "Cancelar" alvo amplo.
- Texto explícito de que 0 é válido e que o motorista não é notificado.
- Foco visível por teclado (global em `app.css`); `prefers-reduced-motion` respeitado.

## Regra de domínio relacionada
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.1** correção pós-finalização é do laticínio (origem registrada, mesmo com a rota fechada); **§3.3** reabertura/correção com rota fechada.
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C3** correção × conflito (correção do laticínio substitui o valor do motorista; pode ser 0).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F3** (não registrado × 0: lançar quem não tinha registro); **F5** (admin também finaliza/reabre).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q19** fim do dia; versionamento do modelo **invisível na UI** (#26: sem número/"versão"; comunicar efeito + histórico "O que mudou" sem numeração).

> **Observação (estado atual real):** No **app** (`screens/29-rota-detalhe.html`) a app bar mostra a rota como **"Rota Norte"** no kicker (`Rota Norte · finalizada · 16 jun`), o `recalc()` usa a base **1.420 L** e há 4 produtores listados de um total de **16**, mantendo os demais como base ilustrativa fixa (`1420 - (96+88+0+74)`). Na **web** (`web/js/rota-detalhe.js`) não há base fixa: `recalc()` **soma só as linhas listadas** com valor (a rota padrão `terca-sul` lista 4 produtores). Ver a inconsistência de cálculo no componente 2. Documentado conforme o código presente em cada plataforma.
>
> **Inconsistência ilustrativa de nome de rota:** esta tela rotula a rota de 1.420 L como **"Rota Norte"**, mas em `17-avisos.html` a mesma coleta de 1.420 L aparece como **"Rota Segunda · Norte"** (`Coleta enviada · Rota Segunda · Norte — 1.420 L`). É divergência de dados de protótipo entre telas, não uma regra; sinalizada para alinhamento futuro.
