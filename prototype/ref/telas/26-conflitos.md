# 26 · Resolver conflito

**Papel:** Admin (laticínio) · **Fluxo:** Gestão (reconciliação) · **Plataforma canônica:** **Central web** (`web/`) · **App (RN):** subconjunto essencial

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. A resolução de conflito existe **nas duas plataformas**. A **web** é a **referência do padrão compartilhado**; onde o app diverge, trata-se de **inconsistência a reconciliar** (web como referência), não de algo a descartar. Conflitos não têm visualização rica exclusiva da web — a única diferença é a riqueza da reconciliação (N medições, valor do laticínio, agrupamento por dia), que a web traz completa e o app ainda não. As notas **(RN)** descrevem como cada componente se traduz no app.

**Implementações:**
- **Central web (implementação canônica):** **aba "Conflitos" de `web/pendencias.html`** + `web/css/pendencias.css` + `web/js/pendencias.js`. É a referência do padrão; tudo que este spec descreve em detalhe de classe/comportamento refere-se a ela, salvo quando marcado **(RN)**. Não é uma página própria: a entrada é o widget **Pendências → `pendencias.html?tab=conf`** do painel (componente 3 da [tela 13](13-painel.md)); a aba é selecionada por `mostrar('conf')` (lendo `?tab=`).
- **App RN:** `screens/26-conflitos.html`. ⚠ **Inconsistência a reconciliar:** o HTML atual do app está **incompleto vs. a regra [F9](../04-views-e-fluxos.md)** e diverge da web — **não** tem a opção "Valor do laticínio" (`.pick-admin`), **não** agrupa por dia (só um bloco) e mostra **apenas 2 medições** por produtor (sem a 3ª, ex.: apoio "Marcos Teles"). Alinhar à web (comportamento canônico abaixo), mantendo o layout de cartões nativos.

> Quando mais de um motorista coleta na mesma rota (titular, substituto e eventuais apoios), o mesmo produtor pode ter **duas ou mais** medições no dia. Aqui o admin escolhe, produtor a produtor, qual valor vale — **ou registra o valor do laticínio** quando nenhuma das medições está certa. Nada é descartado sozinho. A confirmação **grava um evento origem=admin que substitui os demais**. As pendências podem **acumular por vários dias**; na aba "Conflitos" de `web/pendencias.html` aparecem **agrupadas por dia**, em blocos de ação independentes.

---

## Propósito
Resolver o **conflito** de coleta múltipla: dois ou mais motoristas (titular, substituto, apoio) registraram a mesma rota, gerando **N valores** por produtor. O admin seleciona o valor correto de cada produtor **ou digita o valor do laticínio**; ao confirmar, o sistema **gera um registro do laticínio (origem=admin) que substitui os demais** — sem apagar os originais automaticamente. O **mesmo produtor pode estar em mais de um conflito** (em dias/rotas diferentes), cada um resolvido de forma independente.

## Navegação (de / para)
- **Chega de:** `13-painel.html` (no app RN, alerta de conflito `.alert.danger`) e `17-avisos.html` (notificação "Conflito de coleta"). O botão "Voltar" leva sempre a `13-painel.html`. **No painel web** o alerta "Precisa de você" foi removido: a entrada agora é o widget **Pendências → `pendencias.html?tab=conf`** (conflitos são uma aba de `pendencias.html`, não uma página própria).
- **Vai para:**
  - `13-painel.html` — botão "Voltar" (app bar) e após resolver (toast → redireciona em ~1,3 s).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a rota/data em conflito e permitir recuar.
- **Design system:** `.appbar`, `.ab-back` (44px), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Rota Quinta · Oeste · 11 jun` · título `Resolver conflito`.
- **Acessibilidade:** `.ab-back` com `aria-label="Voltar"`; foco visível (camada global `app.css`).
- **Interação/navegação:** voltar → `13-painel.html`.

### 2. Contexto do conflito (cartão de aviso)
- **Propósito:** explicar a causa e tranquilizar (nada é descartado sozinho).
- **Design system:** `.ctx` (estilo local em `--danger-wash`, borda avermelhada) > `.ci` (ícone calendário SVG 20px) + `.ct` (título) + `.cs` (texto).
- **Copy/dados (exemplo):** título `Dois registros para a mesma rota` · texto `Antônio (titular) e Carla (substituta) coletaram nesta rota. Escolha o valor certo de cada produtor — nada é descartado sozinho.`
- **Acessibilidade:** ícone decorativo; cores de alerta com contraste suficiente; não confiar só na cor.
- **Regra de domínio:** conflito por produtor (titular + substituto) — ver [F9](../04-views-e-fluxos.md).

### 3. Agrupamento por dia + rótulo de contagem
- **Design system:** na web, divisor de dia `.day-divider` (`.dd-date`/`.dd-line`/`.dd-count`) por bloco (`.daygroup`) — cada bloco tem seu próprio `.ctx`, seus cartões e seu botão. No app, hoje só `.section-label`.
- **Copy/dados (exemplo):** no web, cada dia é um bloco: `Quinta · 11 jun` · `2 produtores em conflito`; `Terça · 09 jun` · `1 produtor em conflito` (este último com o produtor `Sebastião Alves`, titular `310 L` × substituto `295 L`). O **mesmo produtor pode ter conflitos independentes em dias/rotas diferentes**, cada um em seu bloco.
- ⚠ **Inconsistência a reconciliar (app):** `screens/26-conflitos.html` **não agrupa por dia** — exibe um único `.section-label` (`2 produtores em conflito`) sem `.daygroup`/`.day-divider`. A web é canônica (blocos por dia, ação independente). Alinhar o app.
- **Regra de domínio:** pendências acumulam por vários dias; cada dia é um **bloco de ação** com seu próprio botão de confirmação ([F9](../04-views-e-fluxos.md)).

### 4. Cartões de conflito por produtor (N medições + valor do laticínio)
- **Propósito:** para cada produtor, mostrar **todas as medições em conflito (duas ou mais)** e deixar escolher uma — ou registrar o valor do laticínio.
- ⚠ **Inconsistência a reconciliar (app):** `screens/26-conflitos.html` mostra **só 2 medições** por produtor (titular + substituto) e **não** tem a opção `.pick-admin` ("Valor do laticínio"). A web é canônica: pode haver **3+** medições (ex.: Benedita Rocha tem titular `88 L`, substituta `102 L` e apoio "Marcos Teles" `95 L`) e **sempre** há a opção do valor do laticínio. Alinhar o app.
- **Design system:** `.conf` (`[data-conf]`, surface, `--r-lg`, `--shadow-1`) > `.cf-name` (display) + `.cf-loc` (muted) + **N** `.pick` empilhadas (`.ck` rádio circular, `.who` > `.w1`/`.w2`, `.lit.num` com `<small>` para a unidade). Selecionada usa `.pick.sel`. A última opção é `.pick.pick-admin` (borda tracejada) com `.tag` "Você define" + `input` numérico (`.adminval`) onde o admin digita os litros do laticínio.
- **Copy/dados (exemplo):**
  - **João Mendes** — `Sítio Três Lagoas` · `Antônio Silva` `Titular · 08:14` `245 L` (selecionada); `Carla Nunes` `Substituta · 09:02` `230 L`; `Valor do laticínio` — campo aberto.
  - **Benedita Rocha** — `Sítio Três Lagoas` · `Antônio Silva` `Titular · 08:20` `88 L`; `Carla Nunes` `Substituta · 09:08` `102 L` (selecionada); `Marcos Teles` `Apoio · 09:41` `95 L`; `Valor do laticínio` — campo aberto. *(três medições — mais de duas)*
- **Acessibilidade:** o `.ck` é um rádio visual — `role="radiogroup"` no `.picks` e `role="radio"` + `aria-checked` em cada `.pick`; cada opção anuncia quem, papel, horário e valor; o campo do laticínio tem `aria-label`. (Em RN: grupo de rádio + `TextInput` numérico.)
- **Interação/navegação:** seleção é **por cartão** (escopo `[data-conf]`): ao clicar em uma `.pick`, remove `.sel` das irmãs e marca a clicada. Escolher o valor do laticínio foca o campo; só dígitos (litros inteiros). Escolhas independentes entre produtores.
- **Regra de domínio:** escolher um valor por produtor **ou** o valor do laticínio; a projeção não mistura correção e conflito — ver [C3](../05-revisao-de-consistencia.md).

### 5. Ação por dia — Confirmar valores deste dia
- **Propósito:** gravar a resolução de **um bloco/dia** por vez.
- **Design system:** mobile `.btn.btn-primary.btn-block.btn-lg` (≥64px) em `.actions` (`env(safe-area-inset-bottom)`); no painel web, `.block-actions` com `.btn.btn-primary` ao final de cada bloco de dia + nota explicativa.
- **Copy/dados (exemplo):** botão `Confirmar valores deste dia` · nota `Gera um registro do laticínio que substitui os demais.`
- **Acessibilidade:** alvo grande; nota explica a consequência antes da ação.
- **Interação/navegação:** valida o campo do laticínio quando selecionado (exige número); `resolverConflito(bloco)` → toast `Conflitos de <dia> resolvidos · valores gravados`; o bloco sai da lista e os contadores se atualizam (no mobile, `resolver()` redireciona a `13-painel.html` em ~1,3 s).
- ⚠ **Protótipo:** a escolha do admin **deveria gravar um evento origem=admin que substitui os demais** ([C3](../05-revisao-de-consistencia.md)/[F9](../04-views-e-fluxos.md)) — isso **não está representado em nenhuma implementação**. Tanto `resolverConflito()` (web) quanto `resolver()` (app) apenas removem/redirecionam: não persistem o valor escolhido, não distinguem "valor de uma medição" de "valor do laticínio digitado" e não geram o evento que substitui as medições originais.
- **Regra de domínio:** confirmação gera registro origem=admin (laticínio) que substitui os demais — ver [F9](../04-views-e-fluxos.md).

### 6. Toast de confirmação
- **Design system:** `.toast#toast` com `.show`.
- **Copy/dados (exemplo):** `Conflito resolvido · valores gravados`.

---

## Estados
- **Padrão:** cada cartão já tem uma `.pick` pré-selecionada (titular por padrão); o valor do laticínio começa vazio.
- **Seleção alterada:** clicar em outra `.pick` move o `.sel` dentro daquele cartão; demais cartões não mudam.
- **Valor do laticínio:** selecionar a opção foca o campo; confirmar sem preencher mostra `Informe o valor do laticínio antes de confirmar`.
- **Vários dias:** blocos acumulados aparecem em ordem; resolver um bloco remove-o e mantém os demais.
- **Resolvido:** toast de confirmação; no web os contadores (aba + badge) se atualizam e, ao zerar, mostra estado vazio `Sem conflitos em aberto. Tudo conciliado.`.
- ⚠ **Protótipo (bug a corrigir, ambas as abas):** no boot, `renderAv()` chama `atualizarBadge()`, que faz `document.getElementById('navBadge').textContent = …`. **Não existe** `id="navBadge"` — o badge da nav é `.ni-badge` (classe, sem id). O `getElementById` devolve `null` e `null.textContent` **lança erro no load** de `pendencias.html` (afeta as duas abas). Corrigir o seletor para `.ni-badge`.
- ⚠ **Contadores a reconciliar:** as abas mostram `Conflitos · 3` / `Avulsas · 3` (3 conflitos: 2 em 11 jun + 1 em 09 jun; 3 avulsas), mas o badge da sidebar (`.ni-badge`) é **fixo em `2`** no HTML. O badge deveria refletir o total pendente (3 + 3 = 6, como `atualizarBadge()` pretende) — dado a reconciliar.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.actions` usa `env(safe-area-inset-bottom)`; no Android `.plat-android` oculta `.home-indicator`.
- **Bottom sheets:** não há nesta tela (seleção inline por cartão).
- **Alvos de toque:** ≥44px (HIG) e ≥48dp (Material) — botão (64px), "Voltar" (44px) e cada `.pick` (linha ampla) atendem.
- **Mapa RN:** lista de conflitos → `FlatList` de cartões; cada par de opções → grupo de rádio (`Pressable` + `accessibilityRole="radio"`); valores em `.num`/tabular → `Text` com `fontVariant: ['tabular-nums']`; botão → `Pressable`; toast → componente com `AccessibilityInfo`.

## Acessibilidade
- Seleção como grupo de rádio por produtor; estado selecionado exposto a leitores de tela.
- Cartão de contexto com contraste adequado; informação não depende só de cor.
- Valores e horários legíveis por linha; números tabulares.
- Alvos grandes: ação primária ≥64px; "Voltar" 44px.
- Foco visível por teclado (camada global em `app.css`); linguagem simples (público não-técnico).

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F9** (resolução de conflito com **N medições**; admin escolhe um valor ou digita o do laticínio; gera registro origem=admin que substitui os demais).
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C3** (projeção não mistura correção e conflito; runs independentes no mesmo `(produtor, data)` = conflito).
- **Mais de um conflito por produtor:** o mesmo produtor pode aparecer em **vários conflitos** — em dias/rotas diferentes (dias diferentes são rotas diferentes, ver [C2](../05-revisao-de-consistencia.md)), cada um resolvido de forma independente. No painel web ficam **agrupados por dia**.
- Origem titular×substituto×apoio: [`25-rota-editar.md`](../25-rota-editar.md).
