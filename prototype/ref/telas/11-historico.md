# 11 · Histórico

`screens/11-historico.html` · Papel: **Motorista** · Fluxo: **Fim do dia** · Plataforma: iOS/Android (status bar adapta via `data-platform`)

> Resumo da semana (total + sparkline) e lista das coletas passadas por dia, com status por rota (Enviado / Reaberta / Conflito) e o chip de entrega no laticínio refletindo a confirmação opcional do motorista.

---

## Propósito
Dar ao motorista a visão consolidada do seu trabalho recente: quanto coletou na semana e o histórico diário de rotas com seus status. Tela com tabbar (uma das quatro abas principais). O chip de **entrega** na linha de hoje é injetado em runtime conforme `localStorage.coleta.entrega`.

## Navegação (de / para)
- **Chega de:** tabbar (aba "Histórico" ativa) — alcançável de `03-inicio.html`, `04-rota.html`, `13-painel.html`; também de `17-avisos.html` (notificações com `href="11-historico.html"`).
- **Vai para:**
  - `13-painel.html` — linhas com status `Reaberta` (dia 12) e `Conflito` (dia 11) são links.
  - Tabbar: `03-inicio.html` (Início), `04-rota.html` (Rota), `11-historico.html` (Histórico, ativa), `13-painel.html` (Painel).
- **Observação:** linhas "Enviado" (16, 15, 10) **não** são links (são `<div>`).

---

## Componentes

### 1. App bar — título (sem voltar)
- **Propósito:** identificar a seção; tela de nível de aba (sem botão voltar).
- **Design system:** `.appbar`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Suas coletas` · título `Histórico`.

### 2. Card da semana (hero)
- **Propósito:** total da semana em destaque com mini-gráfico.
- **Design system:** `.week` (custom local, gradiente verde escuro, texto branco, `--shadow-2`), `.wl` (rótulo), `.wv.num` (display 40px) + `small`, `.wmeta`, `.spark > i` (sparkline de barras).
- **Copy/dados (exemplo):** rótulo `Esta semana` · valor `5.840 L` · meta `6 rotas` · `68 produtores` · sparkline 6 barras (60/80/55/90/70/100%).
- **Acessibilidade:** número com `tabular-nums`; sparkline decorativa (dados também em texto).

### 3. Rótulo de mês
- **Design system:** `.section-label`.
- **Copy:** `Junho`.

### 4. Lista de coletas por dia
- **Propósito:** prestação de contas diária com status.
- **Design system:** `.row` (algumas como `<a>`, outras `<div>`), `.r-lead` custom (dia `<b>` + abreviação do dia `<span>`, fundo `--surface-2`), `.r-main` (`.r-title`/`.r-sub`), `.r-trail` (`.r-amount.num` + `small`, `.chip`).
- **Copy/dados (exemplo):**
  - `16 · Ter` — `Rota Terça · Sul` · `14 produtores` · `1.180 L` · chip `Enviado` (ok). **Linha de hoje** (`#rowHoje`), recebe o chip de entrega via JS.
  - `15 · Seg` — `Rota Segunda · Norte` · `16 produtores` · `1.420 L` · chip `Enviado` (ok).
  - `12 · Sex` — `Rota Sexta · Leste` · `12 produtores` · `1.305 L` · chip `Reaberta` (warn) → `13-painel.html`.
  - `11 · Qui` — `Rota Quinta · Oeste` · `13 produtores · com substituto` · `1.260 L` · chip `Conflito` (danger) → `13-painel.html`.
  - `10 · Qua` — `Rota Quarta · Centro` · `11 produtores` · `980 L` · chip `Enviado` (ok).
- **Acessibilidade:** chips com `.dot` + texto (estado redundante além da cor); valores com `tabular-nums`.

### 5. Chip de entrega (injetado em runtime)
- **Propósito:** refletir a confirmação opcional de entrega do leite no laticínio (vinda da tela 10).
- **Design system:** `.chip ok` / `.chip warn` com `.dot`, anexado ao `.r-trail` da linha de hoje por JS.
- **Copy/dados:** `Entregue` (ok) quando `localStorage.coleta.entrega !== 'pendente'`; `Entrega pendente` (warn) quando `=== 'pendente'`.
- **Interação:** IIFE lê `coleta.entrega` (try/catch) e cria o chip.
- **Regra de domínio:** entrega opcional pós-finalização — ver [F14](../04-views-e-fluxos.md).

### 6. Tabbar
- **Propósito:** navegação principal entre as quatro seções.
- **Design system:** `.tabbar`, `.tab` (`.active` em "Histórico"), `.home-indicator` abaixo.
- **Copy/dados:** `Início` (`03-inicio.html`), `Rota` (`04-rota.html`), `Histórico` (ativa), `Painel` (`13-painel.html`).
- **Plataforma:** `js/chrome.js` oculta a aba "Painel" quando `localStorage.coleta.papel === 'motorista'` (o seletor casa o `href` `13-painel.html`); para admin/ambos a aba permanece visível.

---

## Estados
- **Status por rota:** `Enviado` (ok), `Reaberta` (warn, link p/ painel), `Conflito` (danger, link p/ painel).
- **Entrega (linha de hoje):** `Entregue` (ok) × `Entrega pendente` (warn), conforme `coleta.entrega`.
- **Aba Painel:** visível para admin × oculta para motorista (via `chrome.js`, conforme `coleta.papel`).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras / home indicator:** `.screen.has-tabs` com `.home-indicator` (iOS); no Android, `.plat-android` oculta o indicador e usa insets do sistema.
- **Tabbar:** em RN, `bottom tabs` (React Navigation); ocultar "Painel" por papel via opções condicionais (no protótipo HTML isso é feito pelo `chrome.js` conforme `coleta.papel`); abas com ≥48dp/44px.
- **Persistência:** `localStorage.coleta.entrega`/`coleta.papel` → **`AsyncStorage`** em RN.
- **Alvos de toque:** linhas e abas como elementos acionáveis ≥48dp/44px.
- **Mapa RN:** lista de dias → `FlatList`; hero da semana → `View` + sparkline (`View`/SVG); valores → `Text` com `tabular-nums`; linhas com status → `Pressable` (apenas as que navegam); diferenças finas via `Platform.select`.

## Acessibilidade
- Chips de status com ponto + rótulo (não dependem só de cor).
- Números com `tabular-nums` para leitura comparável.
- Linhas navegáveis são links explícitos (apenas Reaberta/Conflito); as demais são informativas.
- Foco visível e `prefers-reduced-motion` (camada global `app.css`).

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F14** (entrega no laticínio, opcional → chip de entrega).
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.3** (reabrir/excluir; status "Reaberta").
