# 27 · Coleta fora da rota (avulsa)

**Papel:** Admin (laticínio) · **Fluxo:** Gestão (fila de revisão) · **Plataforma canônica:** **Central web** (`web/`) · **App (RN):** subconjunto essencial

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. A fila de avulsas existe **nas duas plataformas**. A **web** é a **referência do padrão compartilhado**; onde o app diverge, trata-se de **inconsistência a reconciliar** (web como referência), não de algo a descartar. O fluxo de decisão (vincular / criar-e-vincular / descartar — [F10](../04-views-e-fluxos.md)) é o mesmo; muda só a apresentação: **tabela + kebab** na web, **opt-cards + CTA** no app. As notas **(RN)** descrevem como cada componente se traduz no app.

**Implementações:**
- **Central web (implementação canônica):** **aba "Avulsas" de `web/pendencias.html`** + `web/css/pendencias.css` + `web/js/pendencias.js`. É a referência do padrão; tudo que este spec descreve em detalhe de classe/comportamento refere-se a ela, salvo quando marcado **(RN)**. Não é uma página própria: a entrada é o widget **Pendências → `pendencias.html?tab=av`** do painel ([tela 13](13-painel.md)); a aba é selecionada por `mostrar('av')` (lendo `?tab=`).
- **App RN:** `screens/27-avulsa.html`. ⚠ **Inconsistência a reconciliar:** o app resolve **uma coleta por vez** (hero + opt-cards), enquanto a web é uma **fila/tabela** com várias avulsas. Dados também divergem (app mostra **1** avulsa; web mostra **3** — ver "Dados"). A web é canônica; alinhar o app à mesma fila e dados.

> Fila de revisão de coletas avulsas (fora de rota): o admin decide vincular a um produtor existente, criar produtor e vincular, ou descartar — enquanto não vinculada, os litros não entram no total ([C6](../05-revisao-de-consistencia.md)).

---

## Propósito
Resolver uma coleta **registrada fora da rota** (sem produtor atribuído). A tela apresenta a coleta órfã com valor, contexto e localização aproximada, e oferece três caminhos mutuamente exclusivos: **vincular a um produtor existente**, **criar produtor e vincular**, ou **descartar**. O texto deixa explícito que a coleta **não conta no total até ser vinculada** (regra de domínio C6).

## Navegação (de / para)
- **Chega de:** `13-painel.html` (no app RN, botão "Voltar" da app bar aponta para lá; e há um alerta `.alert.warn` no painel que liga a `27-avulsa.html`) · `17-avisos.html` (aviso "Coleta fora da rota" → `27-avulsa.html`). **No painel web** o alerta "Precisa de você" foi removido: a entrada agora é o widget **Pendências → `pendencias.html?tab=av`** (avulsas/"Fora de rota" são uma aba de `pendencias.html`).
- **Vai para:**
  - `13-painel.html` — pela seta "Voltar" da app bar, e automaticamente após confirmar/descartar (`location.href` após o toast, ~1,3 s).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a fila de revisão e permitir recuar sem decidir.
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Fila de revisão` · título `Coleta fora da rota`.
- ⚠ **Inconsistência a reconciliar (nomenclatura):** o app intitula a tela `Coleta fora da rota`, enquanto a web rotula a aba e o painel como **`Avulsas`** / **`Fora de rota`** (e o painel `web/painel-web.html` chama `Fora de rota`). Padronizar o termo entre as plataformas.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`; foco visível (camada global `app.css`).
- **Interação/navegação:** voltar → `13-painel.html`.

### 2. Hero da coleta avulsa
- **Propósito:** mostrar o número-âncora (litros órfãos) e o contexto de origem.
- **Design system:** bloco local `.avhero` (dourado `--milk-deep`, fundo `oklch(96% 0.05 88)`), `.v.num` (display 46px, tabular), `.m` (linha de metadados), `.note` (aviso de não-contabilização).
- **Copy/dados (exemplo):** valor `120 L` · metadados `Antônio · Rota Sul · 16 jun, 10:42` · nota `Registrada perto da Comunidade Pé de Serra · não conta no total até ser vinculada.`
- **Acessibilidade:** número grande com `font-variant-numeric: tabular-nums`; dourado-leite usado só no total.
- **Regra de domínio:** avulsa não soma no total até vínculo — ver [C6](../05-revisao-de-consistencia.md) e [F10](../04-views-e-fluxos.md).

### 3. Seletor de ação (opt-cards radio)
- **Propósito:** escolher o destino da coleta — escolha única.
- **Design system:** `.section-label` (`O que fazer com esta coleta?`) + três `.opt-card.radio` com `.ck` (check) e `.oc-main` (`.oc-t`/`.oc-s`); a opção ativa recebe `.sel`. Atributos `data-act="vincular|criar|descartar"`.
- **Copy/dados (exemplo):**
  - `Vincular a um produtor` · `Atribui os 120 L a um produtor existente` (selecionada por padrão).
  - `Criar produtor e vincular` · `Cadastra um novo produtor com esta coleta`.
  - `Descartar` · `Registro indevido, não entra na conta`.
- **Acessibilidade:** alvos grandes (cards); estado selecionado por classe `.sel` (no protótipo é visual, não há `aria-checked` — ver incerteza).
- **Interação/navegação:** ao escolher, troca o `.sel`, mostra/esconde o picker (só em "vincular") e reescreve o rótulo do CTA: `Vincular coleta` / `Criar e vincular` / `Descartar coleta`. Em "descartar" o CTA vira `.btn-secondary` com texto em `--danger`.

### 4. Picker de produtor (condicional)
- **Propósito:** escolher a qual produtor existente atribuir os litros.
- **Design system:** bloco local `.picker` (visível só quando `act==='vincular'`, classe `.show`), `.section-label` (`Escolher produtor`), `.search` (campo de busca com ícone de lupa) e lista de `.opt-card.radio` com `data-prod` (primeiro com `.sel`).
- **Copy/dados (exemplo):** placeholder `Buscar produtor`; produtores `José Pereira · Comunidade Pé de Serra`, `Antônio Bezerra · Comunidade Pé de Serra`, `Sítio do Zé · Comunidade Pé de Serra`.
- **Acessibilidade:** busca por texto; cada item é card clicável; seleção única via `.sel`.
- **Interação/navegação:** clicar em um `data-prod` move o `.sel` para ele (busca não filtra de fato no protótipo).
- ⚠ **Protótipo (criar-e-vincular cairia na localidade errada):** na web, `confirmarCriar()` pré-seleciona a localidade da avulsa fazendo `option.text === a.local`. Mas a avulsa de 12 jun (Marcos Teles) usa `local: 'Estrada do Riacho'`, que **não existe** no `<select id="criarLoc">` (opções: `Sítio Boa Vista`, `Comunidade Pé de Serra`, `Fazenda Santa Clara`, `Recanto do Vale`, `Bairro Rural Ipê`). Como não há match, o select fica no índice 0 (`Sítio Boa Vista`) e o produtor criado seria **vinculado à localidade errada** silenciosamente. Corrigir: alinhar o catálogo de localidades do select à fonte real (as mesmas usadas em `AV`/`PRODUTORES`, que incluem `Estrada do Riacho`) ou bloquear localidades inexistentes.

### 5. CTA primário (rodapé fixo)
- **Propósito:** confirmar a ação escolhida.
- **Design system:** `.actions` (padding com `env(safe-area-inset-bottom)`), `.btn.btn-primary.btn-block.btn-lg` (≥64px); vira `.btn-secondary` (texto `--danger`) quando a ação é descartar.
- **Copy/dados (exemplo):** `Vincular coleta` / `Criar e vincular` / `Descartar coleta` (conforme a ação).
- **Acessibilidade:** alvo ≥64px; cor de perigo no descarte sinaliza ação destrutiva.
- **Interação/navegação:** `confirmar()` mostra toast `Coleta vinculada · 120 L` (ou `Coleta descartada`) e vai para `13-painel.html`.

### 6. Toast de confirmação
- **Design system:** `.toast` (`#toast`).
- **Copy/dados (exemplo):** `Coleta vinculada · 120 L` ou `Coleta descartada`.
- **Interação/navegação:** exibido ~1,3 s antes do redirect ao painel.

---

## Estados
- **Padrão:** ação **Vincular** pré-selecionada; picker de produtor visível; CTA `Vincular coleta`.
- **Criar:** picker oculto; CTA `Criar e vincular` (o cadastro em si não é detalhado nesta tela do protótipo).
- **Descartar:** picker oculto; CTA `.btn-secondary` em vermelho `Descartar coleta`.
- **Confirmado:** toast + redirect a `13-painel.html`.
- ⚠ **Protótipo (bug a corrigir, ambas as abas da web):** no boot, `renderAv()` chama `atualizarBadge()`, que faz `document.getElementById('navBadge').textContent = …`. **Não existe** `id="navBadge"` — o badge da nav é `.ni-badge` (classe, sem id). `getElementById` devolve `null` e `null.textContent` **lança erro no load** de `pendencias.html` (afeta as abas Conflitos e Avulsas). Corrigir o seletor para `.ni-badge`.
- ⚠ **Contadores a reconciliar:** as abas mostram `Conflitos · 3` / `Avulsas · 3`, mas o badge da sidebar (`.ni-badge`) é **fixo em `2`** no HTML. O badge deveria refletir o total pendente (6, como pretende `atualizarBadge()`) — dado a reconciliar.

## Apresentação canônica (web · aba "Avulsas" de `web/pendencias.html`)
A web é a referência. As avulsas **acumuladas** aparecem como **tabela** (`.tbl.cards`, mesmo padrão de `web/historico.html`), uma linha por coleta — não como cartão único. **Há 3 avulsas em aberto** (dados em `pendencias.js`, ver "Dados"):
- **Colunas:** `Data` (data + hora) · `Coleta` (litros em `--milk-deep`) · `Motorista` (motorista + rota) · `Local aproximado` · coluna de ações (kebab). O badge do painel (`#avBadge`) mostra `N coletas · X L fora do total`.
- **Ações condensadas no kebab:** botão `.iact` (⋮) abre `#rowMenu` (`.rm-item`) com `Vincular a produtor` (abre `#vinModal` com busca entre todos os produtores), `Criar produtor e vincular` (abre `#criarModal`) e `Descartar` (item `.danger`, remove direto com toast).
- **Resolver uma linha** remove-a de `AV`, re-renderiza (`renderAv()`), recalcula o contador da aba (`Avulsas · N`) e o total "X L fora do total"; tabela vazia mostra `Nenhuma coleta avulsa aguardando. Tudo vinculado.`.
- **Responsivo:** no mobile a tabela vira cartões (`.tbl.cards`).
- O fluxo de decisão (vincular / criar-e-vincular / descartar) é o mesmo de **F10**; muda só a apresentação (tabela + kebab na web, opt-cards + CTA no app RN).
- ⚠ **Inconsistência a reconciliar (dados):** o app (`screens/27`) mostra **1** avulsa (`120 L`, Antônio · Rota Sul, perto da Comunidade Pé de Serra), enquanto a web tem **3** (ver "Dados"). Canônico = web (fila com várias).

## Dados (canônico · `web/js/pendencias.js`)
`AV` — três coletas avulsas em aberto, somando **265 L fora do total**:
- `16 jun 10:42` · `120 L` · Antônio Silva · Rota Terça · Sul · Comunidade Pé de Serra.
- `14 jun 07:18` · `85 L` · Carla Nunes · Rota Sexta · Leste · Sítio Boa Vista.
- `12 jun 16:05` · `60 L` · Marcos Teles · Rota Segunda · Norte · **Estrada do Riacho** (localidade ausente do `<select id="criarLoc">` — ver componente 4).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** rodapé `.actions` usa `env(safe-area-inset-bottom)` (home indicator iOS); no Android, insets do sistema e **sem** home indicator (`.plat-android` oculta).
- **Alvos de toque:** ≥44px (HIG iOS) e ≥48dp (Material Android) — opt-cards e CTA (64px) cobrem ambos.
- **Mapa RN:** hero/labels → `Text`; opt-cards e lista de produtores → `Pressable`/`FlatList`; busca → `TextInput`; CTA → `Pressable`; o picker condicional é renderização condicional por estado; toast → componente próprio ou `Snackbar`/`Modal`; ação destrutiva pode usar `ActionSheetIOS` (estilo destrutivo) ou diálogo Material; diferenças finas via `Platform.select`.

## Acessibilidade
- Alvos grandes (cards de opção; CTA ≥64px).
- Descarte com cor de perigo e rótulo claro `Descartar coleta`.
- Foco visível por teclado (camada global em `app.css`); `prefers-reduced-motion` respeitado.
- Linguagem simples para público de gestão não-técnico.

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F10** (coleta avulsa).
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C6** (avulsa não conta no total até ser vinculada).
