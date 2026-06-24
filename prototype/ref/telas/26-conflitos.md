# 26 · Resolver conflito

`screens/26-conflitos.html` · Papel: **Admin** · Fluxo: **Gestão (reconciliação)** · Plataforma: iOS/Android (RN)

> Quando mais de um motorista coleta na mesma rota (titular, substituto e eventuais apoios), o mesmo produtor pode ter **duas ou mais** medições no dia. Aqui o admin escolhe, produtor a produtor, qual valor vale — **ou registra o valor do laticínio** quando nenhuma das medições está certa. Nada é descartado sozinho. A confirmação gera um registro do laticínio que substitui os demais. As pendências podem **acumular por vários dias**; no painel web (`web/pendencias.html`) aparecem **agrupadas por dia**, em blocos de ação independentes.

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
- **Design system:** `.section-label` (mobile) / no painel web, divisor de dia `.day-divider` (`.dd-date`/`.dd-line`/`.dd-count`) por bloco.
- **Copy/dados (exemplo):** `2 produtores em conflito`; no web, cada dia é um bloco: `Quinta · 11 jun` · `2 produtores em conflito`, `Terça · 09 jun` · `1 produtor em conflito`.
- **Regra de domínio:** pendências acumulam por vários dias; cada dia é um **bloco de ação** com seu próprio botão de confirmação.

### 4. Cartões de conflito por produtor (N medições + valor do laticínio)
- **Propósito:** para cada produtor, mostrar **todas as medições em conflito (duas ou mais)** e deixar escolher uma — ou registrar o valor do laticínio.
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
- **Interação/navegação:** valida o campo do laticínio quando selecionado (exige número); `resolverConflito(bloco)` → toast `Conflitos de <dia> resolvidos · valores gravados`; o bloco sai da lista e os contadores se atualizam (no mobile, redireciona a `13-painel.html` em ~1,3 s).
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
- **Resolvido:** toast de confirmação; no web os contadores (aba + badge) se atualizam e, ao zerar, mostra estado vazio `Sem conflitos em aberto`.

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
