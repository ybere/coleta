# 27 · Coleta fora da rota (avulsa)

`screens/27-avulsa.html` · Papel: **Admin** · Fluxo: **Gestão (fila de revisão)** · Plataforma: iOS/Android (RN)

> Fila de revisão de uma coleta avulsa (fora de rota): o admin decide vincular a um produtor existente, criar produtor e vincular, ou descartar — enquanto não vinculada, os litros não entram no total.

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

## Apresentação no painel web (admin · `web/pendencias.html`)
No painel web as avulsas **acumuladas** não aparecem como cartão único, e sim como **tabela** (`.tbl.cards`, mesmo padrão de `web/historico.html`), uma linha por coleta:
- **Colunas:** `Data` (data + hora) · `Coleta` (`.cell-id` com avatar `AV` + litros em `--milk-deep`) · `Motorista` (motorista + rota) · `Local aproximado` · `Status` (`.badge.warn` `Aguardando vínculo`).
- **Ações condensadas no kebab:** botão `.iact` (⋮) abre `.rowmenu` (`.rm-item`, igual ao histórico) com `Vincular a produtor` (abre modal parametrizado pelo valor/origem), `Criar produtor e vincular` e `Descartar` (item `.danger`).
- **Resolver uma linha** remove-a, recalcula o contador da aba (`Avulsas · N`) e o total "X L fora do total"; tabela vazia mostra estado `Tudo vinculado`.
- **Responsivo:** no mobile a tabela vira cartões (`.tbl.cards`).
- O fluxo de decisão (vincular / criar-e-vincular / descartar) é o mesmo de **F10**; muda só a apresentação (tabela + kebab no web, opt-cards + CTA no mobile RN).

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
