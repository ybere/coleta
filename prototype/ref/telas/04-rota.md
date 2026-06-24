# 04 · Rota de hoje

`screens/04-rota.html` · Papel: **Motorista** · Fluxo: **Coleta** · Plataforma: iOS/Android (status bar adapta via `data-platform="ios"`)

> Painel da rota em andamento: progresso (produtores e litros), lista de localidades/paradas em ordem livre, atalho para coletar fora da rota e botão para finalizar o dia.

---

## Propósito
Conduzir a coleta do dia: mostrar o **progresso** consolidado (produtores registrados e litros), listar as **localidades** com seu status individual (concluída / em andamento / a coletar) e deixar claro que a **ordem é livre** (F2). Dá acesso a cada parada, à coleta avulsa (fora da rota) e à finalização.

## Navegação (de / para)
- **Chega de:** `03-inicio.html` (botão "Iniciar coleta de hoje" e ao assumir rota de colega); retorno de `05-localidade.html` (voltar / concluir parada) e de `08-buscar-produtor.html`/`09-avulsa-motorista.html` (fluxo da avulsa). Aba "Rota" da tabbar.
- **Vai para:**
  - `05-localidade.html` — qualquer linha de localidade (todas apontam para a mesma tela no protótipo).
  - `08-buscar-produtor.html` — botão "Coletar produtor fora da rota".
  - `10-finalizar.html` — botão "Finalizar coleta do dia".
  - `12-sync.html` — ação "Sincronizar" na app bar.
  - **Tabbar:** `03-inicio.html`, `04-rota.html` (ativa), `11-historico.html`, `13-painel.html`.

---

## Componentes

### 1. App bar — título da rota + sincronizar
- **Propósito:** identificar a rota em andamento e permitir sincronizar.
- **Design system:** `.appbar`, `.ab-kicker` (`Em andamento`), `.appbar h1`, `.ab-action` (ícone de sincronizar).
- **Copy:** kicker `Em andamento` · título `Rota Terça · Sul`.
- **Acessibilidade:** `aria-label="Sincronizar"`; ação 44px.
- **Interação:** sincronizar → `12-sync.html`.

### 2. Banner de rastreio
- **Propósito:** informar que a rota está sendo rastreada enquanto o app está aberto.
- **Design system:** `.track-banner` (texto em `--brand-ink`) com `.pulse` (ponto animado `--brand-bright`).
- **Copy:** `Rastreando sua rota enquanto o app está aberto`.
- **Acessibilidade:** ponto é decorativo; coerente com o consentimento "só enquanto aberto" (tela 02).

### 3. Cartão de progresso
- **Propósito:** dar os dois números-âncora do dia (produtores e litros).
- **Design system:** `.prog-card` (`--r-lg`, `--shadow-2`), `.pc-count.num` (display 34px) com `small` "de 14", `.pc-sub`, `.pc-liters` (`.v` em `--milk-deep` para litros, `.l`), `.progress > i` (barra preenchida).
- **Copy/dados (exemplo):** `4 de 14` `produtores registrados`; `248 L` `coletado até agora`; barra em `width:29%`.
- **Acessibilidade:** números em `--display`/`.num` (tabular); litros em dourado-leite (token de domínio). **Pendência:** a `.progress` não tem `role="progressbar"`/`aria-valuenow` — adicionar em RN.

### 4. Nota de ordem livre
- **Propósito:** deixar claro que a sequência numerada é apenas sugestão.
- **Design system:** `.ord-note` (ícone "i" + texto em `--faint`).
- **Copy:** `A ordem é só uma sugestão. Você pode coletar em qualquer ordem.`
- **Regra de domínio:** ordem livre — ver [F2](../04-views-e-fluxos.md).

### 5. Lista de localidades (paradas)
- **Propósito:** prestar conta por parada e dar acesso a cada uma.
- **Design system:** `.row` (variações `.done`, `.pending`) com `.r-lead` (check em verde quando `.done`, ou `.badge-n` com número em `--display`), `.r-main` (`.r-title`/`.r-sub`), `.r-trail` com `.chip` de status (`.ok`/`.warn`/neutro, com `.dot`) e `.r-prog.num` (litros ou contagem).
- **Copy/dados (exemplo):**
  - `Sítio Boa Vista` · `3 produtores` · chip `Concluída` (`.ok`) · `312 L` — linha `.done`.
  - `Comunidade Pé de Serra` · `4 produtores` · chip `Em andamento` (`.warn`) · `1 de 4` — linha `.pending`, com `badge-n` `2`.
  - `Fazenda Santa Clara` · `2 produtores` · chip `A coletar` (neutro) — `badge-n` `3`.
  - `Recanto do Vale` · `3 produtores` · `A coletar` — `badge-n` `4`.
  - `Bairro Rural Ipê` · `2 produtores` · `A coletar` — `badge-n` `5`.
- **Interação:** toda linha → `05-localidade.html` (no protótipo, destino único independente da parada).

### 6. Coletar produtor fora da rota (avulsa)
- **Propósito:** atalho para registrar um produtor que não está na rota do dia.
- **Design system:** `.avulsa` (botão tracejado, ≥56px, em `--brand`) com ícone "+".
- **Copy:** `Coletar produtor fora da rota`.
- **Interação:** → `08-buscar-produtor.html`.
- **Regra de domínio:** coleta avulsa (F4); a avulsa **não conta** no total da rota (C6) — ver [F4](../04-views-e-fluxos.md) e [C6](../05-revisao-de-consistencia.md).

### 7. Finalizar coleta do dia
- **Propósito:** levar ao fechamento do dia.
- **Design system:** `.btn.btn-secondary.btn-block.mt20`.
- **Copy:** `Finalizar coleta do dia`.
- **Interação:** → `10-finalizar.html`. Ponte com [`10-finalizar.md`](10-finalizar.md).

### 8. Tabbar + home indicator
- **Design system:** `.tabbar` (4 tabs, Rota ativa); `.home-indicator`.
- **Plataforma:** `js/chrome.js` oculta a aba Painel para motorista (o seletor casa o `href` `13-painel.html`, conforme `coleta.papel`); `.plat-android` ajusta tabbar e oculta home indicator.

---

## Estados
- **Em andamento (padrão):** progresso parcial; mistura de localidades concluída/em andamento/a coletar.
- **Localidade concluída:** linha `.done`, check verde, chip `Concluída` + litros.
- **Localidade em andamento:** linha `.pending`, chip `Em andamento` + "X de Y".
- **Localidade a coletar:** chip neutro `A coletar`, sem litros.
- **Sem progresso (início):** todas "a coletar", barra 0%, "0 de N" (não montado estaticamente, mas é a variação natural).
- **Avulsa disponível:** botão sempre presente, independente do progresso.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `.statusbar` padrão via `js/chrome.js`/`data-platform`; em RN `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.home-indicator` (iOS) ocultado por `.plat-android`; em RN insets + tabbar por plataforma.
- **Rastreio:** o banner reflete localização "em uso"; em RN o rastreio deve seguir o consentimento da tela 02 (foreground only) e pausar quando o app vai a background.
- **Alvos de toque:** linhas de localidade são grandes (cartões `.row`); botão avulsa ≥56px; finalizar `.btn-block`; ação de sincronizar 44px — cobrem 44px/48dp.
- **Mapa RN:** lista de localidades → `FlatList` com `Pressable`; cartão de progresso → `View` + barra (`role="progressbar"` / `accessibilityValue`); avulsa e finalizar → `Pressable`; navegação por parada deve passar o id real da localidade (no protótipo o destino é fixo).

## Acessibilidade
- Cartões `.row` grandes e legíveis; chips com cor **e** texto (não dependem só de cor).
- Nota de ordem livre reduz pressão de seguir a numeração.
- Foco visível (camada global `app.css`); linguagem simples.
- **A melhorar:** semântica de progresso (`progressbar`/`aria-valuenow`) e rótulos por linha.

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F2** (ordem livre das paradas), **F4** (coleta avulsa), **F5** (finalizar).
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C6** (avulsa não conta no total da rota).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q4** (localidade com 1..N produtores), **Q5/Q7** (litros inteiros e imutáveis).
- Telas ligadas: `05-localidade.html` (parada), `08-buscar-produtor.html` (avulsa), [`10-finalizar.md`](10-finalizar.md) (fechamento), `03-inicio.html` (origem).
