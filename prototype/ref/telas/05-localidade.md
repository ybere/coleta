# 05 · Localidade (parada)

`screens/05-localidade.html` · Papel: **Motorista** · Fluxo: **Coleta** · Plataforma: iOS/Android (status bar adapta via `data-platform="ios"`)

> Tela de uma parada da rota: mapa/endereço, atalho de controle de qualidade da localidade, lista de produtores (registrar/coletado) e conclusão da parada com confirmação de pendentes.

---

## Propósito
Conduzir a coleta **dentro de uma localidade**: confirmar presença no local, abrir o controle de qualidade, registrar a produção de cada produtor (1..N por localidade) e concluir a parada. Ao concluir, se houver produtores ainda **não registrados**, exige uma **confirmação** — voltar e registrar ou atribuir 0 litros a todos.

> **Domínio — desfecho único:** existe só um desfecho, "coletado", com uma quantidade que **pode ser 0** (ver [Q5/Q6](../02-arquitetura-e-dominio.md)). Não há "recusado" nem "sem produção". A copy desta tela usa sempre **"Coletado · 0 L"** para o zero — nunca "sem produção". O que se distingue é **não registrado** (pendente) × **registrado com 0 L** (F3), não o motivo do zero.

## Navegação (de / para)
- **Chega de:** `04-rota.html` (qualquer linha de localidade); também o retorno de `06-coleta.html` (voltar / após registrar a coleta) e de `07-qualidade.html` (voltar / após "Salvar qualidade").
- **Vai para:**
  - `04-rota.html` — botão "Voltar" (app bar) e ao concluir a parada (`concluirParada()` sem pendentes, ou após "Atribuir 0 litros").
  - `06-coleta.html` — qualquer linha de produtor (registrar/ver coleta).
  - `07-qualidade.html` — cartão "Controle de qualidade da localidade".

---

## Componentes

### 1. App bar — voltar + parada
- **Propósito:** identificar a parada (posição na rota) e permitir recuar.
- **Design system:** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"`), `.ab-kicker`, `.appbar h1`.
- **Copy:** kicker `Parada 2 de 5` · título `Comunidade Pé de Serra`.
- **Interação:** voltar → `04-rota.html`.

### 2. Cartão da localidade (mapa + endereço + status)
- **Propósito:** localizar a parada e mostrar presença e progresso.
- **Design system:** `.loc-card` (`--r-lg`, `--shadow-2`), `.loc-map` (mapa estilizado SVG com `.pin`), `.lc-body` (`.name` em `--display`, `.addr` com ícone de pin), `.between` com dois chips: `.chip.ok` "Você está no local" e `.chip.warn` (id `locStatus`) "1 de 4 coletados".
- **Copy/dados (exemplo):** `Comunidade Pé de Serra` · `Estrada do Pé de Serra, km 7` · `Você está no local` · `1 de 4 coletados`.
- **Acessibilidade:** mapa decorativo (`aria-hidden`); chips com cor + texto; o chip de progresso é atualizado dinamicamente.
- **Regra de domínio:** validação suave de geolocalização (presença) — ver [Q17](../02-arquitetura-e-dominio.md).

### 3. Atalho — Controle de qualidade da localidade
- **Propósito:** levar ao teste de qualidade (temperatura / alizarol) da parada.
- **Design system:** `.quality-cta` (cartão dourado, tokens oklch 88; `.q-ic` em dourado, `.q-t`/`.q-s`, `.q-go` chevron).
- **Copy:** `Controle de qualidade da localidade` · `Temperatura e teste do alizarol · pendente`.
- **Interação:** → `07-qualidade.html`.

### 4. Lista de produtores
- **Propósito:** registrar/ver a coleta de cada produtor da localidade.
- **Design system:** `.section-label` `Produtores`; `.row` (variação `.done`) com `.r-lead` (iniciais), `.r-main` (`.r-title`/`.r-sub`), `.r-trail`. Já coletado: `.r-amount.num` + `.chip.ok` "Coletado". Pendente: `.btn.btn-primary` compacto "Registrar" e atributo `data-pend="1"`.
- **Copy/dados (exemplo):**
  - `Maria das Graças` · `Produtora` · `96 L` · chip `Coletado` — linha `.done`.
  - `José Pereira` · `Produtor` · botão `Registrar` — `data-pend="1"`.
  - `Antônio Bezerra` · `Produtor` · `Registrar` — `data-pend="1"`.
  - `Sítio do Zé` · `Produtor` · `Registrar` — `data-pend="1"`.
- **Interação:** toda linha → `06-coleta.html` (registrar/ver).
- **Regra de domínio:** litros inteiros e imutáveis após registro — ver [Q5/Q7](../02-arquitetura-e-dominio.md).

### 5. Concluir parada
- **Propósito:** encerrar a localidade e voltar à rota, com guarda contra esquecer produtores.
- **Design system:** `.btn.btn-primary.btn-block.btn-lg.mt20`; abaixo `.faint.center` de orientação.
- **Copy:** `Concluir parada` · nota `Confira os produtores antes de seguir para a próxima localidade.`
- **Interação:** `concluirParada()` — se não há `.row[data-pend="1"]` → vai direto a `04-rota.html`; se há, abre a bottom sheet de confirmação preenchendo a contagem.

### 6. Bottom sheet — produtores ainda não registrados
- **Propósito:** decidir o destino dos produtores ainda não registrados.
- **Design system:** `.bsheet-scrim`/`.bsheet` (`role="dialog"` `aria-modal` `aria-labelledby`), `.grab`, `.bs-ic` (alerta em `--warn-wash`), h3 com `#pendN`, `.bs-lead`, `.bs-list` > `.bs-item` (`.bi-ic` iniciais, `.bi-t`/`.bi-s`), `.bs-actions` com primária + secundária + `.bs-hint`.
- **Copy/dados (exemplo):** título `Falta registrar 3 produtores`; lead `Estes produtores ainda não tiveram a produção registrada nesta parada. Você pode voltar e registrar os litros, ou atribuir 0 litros a todos.`; itens `José Pereira` / `Antônio Bezerra` / `Sítio do Zé`; ações `Voltar e registrar` / `Atribuir 0 litros a todos`; hint `Atribuir 0 litros registra a coleta destes produtores como 0 L. O laticínio pode corrigir depois.`
- **Interação:** "Voltar e registrar" → `fecharConfirm()` (volta à lista); "Atribuir 0 litros a todos" → `atribuirZero()`: marca cada pendente como `.done` com `0 L` + chip "Coletado", atualiza `#locStatus` para `.chip.ok` "4 de 4 coletados", fecha a sheet, mostra toast e vai a `04-rota.html` após ~1,5s.
- **Regra de domínio:** distinção **não registrado** × **registrado com 0 L** (mesmo desfecho "coletado", quantidade 0); correção pós-registro é do laticínio — ver [F3](../04-views-e-fluxos.md) e [§3.1](../03-refinamentos.md). ⚠ **Protótipo:** o HTML usa o chip/título "Sem produção"; ajustar para "Coletado".

---

## Estados
- **Em andamento (padrão):** 1 produtor coletado, 3 pendentes (`data-pend="1"`); chip de progresso `.warn` "1 de 4 coletados".
- **Produtor coletado:** linha `.done` com litros + chip `Coletado`.
- **Produtor pendente:** botão `Registrar`.
- **Concluir com pendentes:** abre a sheet de confirmação.
- **Concluir sem pendentes:** vai direto à rota.
- **Após "Atribuir 0 litros":** pendentes viram `.done` "0 L · Coletado"; chip da localidade vira `.ok` "4 de 4 coletados"; toast `Parada concluída · N produtores com 0 L`.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `.statusbar` padrão via `js/chrome.js`/`data-platform`; em RN `StatusBar` + `SafeAreaView`. Esta tela usa `.screen` **sem** `has-tabs` (sem tabbar) e sem home indicator próprio.
- **Mapa:** o `.loc-map` é estilizado (SVG); em RN substituir por `MapView` (react-native-maps) com pin na localidade, ou manter ilustração leve quando offline.
- **Bottom sheet:** confirmação de pendentes → `Modal` + `@gorhom/bottom-sheet` (ou Action Sheet). Em decisões com consequência de dados, preferir sheet/dialog explícito (como aqui) a `Alert` simples.
- **Alvos de toque:** "Voltar" 44px; linhas de produtor grandes; "Concluir parada" 64px (`.btn-lg`); ações da sheet `.btn-block`/`.btn-lg` — cobrem 44px(HIG)/48dp(Material). O botão "Registrar" compacto tem 40px de altura mas a linha inteira é tocável.
- **Mapa RN:** lista de produtores → `FlatList` com `data-pend` mapeado a estado; conclusão e atribuição de 0 L → `Pressable` + atualização de estado; persistência dos litros (inteiros, imutáveis, inclusive 0) → backend + `AsyncStorage`/store local no lugar do DOM; `Platform.select` para ajustes finos da sheet.

## Acessibilidade
- Alvos grandes (linhas de produtor, "Concluir parada" 64px) adequados ao público rural.
- Sheet como diálogo (`role="dialog"`, `aria-modal`, `aria-labelledby`); chips com cor + texto.
- Linguagem simples e a distinção 0 L × não registrado explicada em palavras.
- Foco visível (camada global `app.css`); `prefers-reduced-motion` respeitado.
- **A melhorar:** o cartão de qualidade e linhas usam `<a>`; garantir papel/rótulo de botão e área de toque ≥48dp para o botão "Registrar" interno.

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F3** (não registrado × 0 litros), **F2** (ordem livre — esta parada vem da lista da rota).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q4** (localidade 1..N produtores), **Q5/Q7** (litros inteiros e imutáveis), **Q17** (geo validação suave: "Você está no local").
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.1** (correção pós-registro é do laticínio).
- Telas ligadas: `04-rota.html` (origem/retorno), `06-coleta.html` (registro do produtor), `07-qualidade.html` (qualidade da localidade).
