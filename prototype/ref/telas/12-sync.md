# 12 · Sincronização

`screens/12-sync.html` · Papel: **Motorista** · Fluxo: **Fim do dia** · Plataforma: iOS/Android (status bar adapta via `data-platform`)

> Tela offline-first: explica que tudo fica guardado no celular e é enviado sozinho quando o sinal voltar. Mostra a fila de itens pendentes e o botão para tentar sincronizar agora, com os estados sem sinal / enviando / concluído.

---

## Propósito
Tranquilizar o motorista de que **nenhum dado se perde sem sinal** e dar controle para forçar o envio quando há conexão. A tela visualiza a fila guardada (coletas, qualidade, trajeto), anima o progresso do envio e termina no estado "Tudo sincronizado".

## Navegação (de / para)
- **Chega de:** `03-inicio.html` (link "Ver" do card de sincronização; o botão "Voltar" aponta para o início) · `04-rota.html` (ícone "Sincronizar" `.ab-action` na app bar da rota → `12-sync.html`).
- **Vai para:**
  - `03-inicio.html` — botão "Voltar" (app bar) e, após concluir o sync, o botão vira "Pronto" → `03-inicio.html`.

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a seção.
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Seus dados` · título `Sincronização`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`.
- **Interação:** voltar → `03-inicio.html`.

### 2. Hero de status (sem sinal / sincronizado)
- **Propósito:** comunicar o estado geral com cor e copy tranquilizadora.
- **Design system:** `.sync-hero` (custom local, âmbar `--warn-wash` por padrão; `.done` vira verde `--ok-wash`), `.ic` (círculo 84px com ícone), `h2`, `p` (máx. 28ch).
- **Copy/dados (exemplo):** padrão → título `Você está sem sinal` · `Pode coletar tranquilo. Tudo fica guardado no celular e é enviado sozinho quando o sinal voltar.`; concluído → `Tudo sincronizado` · `Todas as coletas de hoje foram enviadas ao laticínio.`
- **Acessibilidade:** estado por cor + ícone + texto.

### 3. Card da fila
- **Propósito:** detalhar o que está aguardando envio.
- **Design system:** `.card` (`#queueCard`), `.between` com `.qcount.num` (`#qtitle`) + `.chip warn`/`.chip ok` (`#qchip`), itens `.qitem` (`.qic` ícone, `.qm` (`.qt`/`.qs`), `.qstat` status), `.qitem.sent` (status verde), `.syncbar > i` (`#bar`/`#barI`, barra de progresso oculta até o sync).
- **Copy/dados (exemplo):** título `6 itens guardados` · chip `Aguardando`. Itens:
  - `5 coletas de leite` · `Rota Terça · Sul` · `Na fila`.
  - `1 controle de qualidade` · `Pé de Serra · com vídeo` · `Na fila`.
  - `Trajeto da rota` · `Atualizado enquanto há sinal` · `Na fila`.
- **Interação:** durante o sync, cada `[data-stat]` vira `Enviado ✓` e a `.syncbar` aparece e a barra enche. (Nota: o JS faz `s.parentElement.parentElement.classList.add('sent')`, mas `.qstat` é filho direto de `.qitem`, então `.sent` cai no `.card`/`#queueCard`, não no `.qitem` — a regra `.qitem.sent .qstat` (verde) não chega a aplicar; só o texto do status muda.)
- **Regra de domínio:** sincronização offline-first / fila — ver [Q12](../02-arquitetura-e-dominio.md).

### 4. Última sincronização
- **Design system:** `.lastsync` (`#last`, custom local, `--faint`).
- **Copy/dados (exemplo):** `Última sincronização: ontem, 18:42` → após concluir, `Última sincronização: agora`.

### 5. Ação primária — Tentar sincronizar / Pronto
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px, `#syncBtn`) em `.actions`, com ícone de refresh.
- **Copy:** `Tentar sincronizar agora` → durante: spinner + `Enviando…` → concluído: `Pronto`.
- **Interação:** `doSync()` (guarda contra reentrância via `syncing`) anima progresso em ticks de 420 ms, marca itens como enviados, e ao chegar a 100% chama `done()`; `done()` troca o `onclick` do botão para ir a `03-inicio.html`.
- **Acessibilidade:** estado de carregamento comunicado por texto ("Enviando…") além do spinner.

---

## Estados
- **Sem sinal (padrão):** hero âmbar, chip `Aguardando`, itens `Na fila`, barra oculta.
- **Enviando:** botão com spinner `Enviando…`, chip `Enviando` (spinner), barra de progresso visível enchendo, itens virando `Enviado ✓`.
- **Concluído:** hero verde `Tudo sincronizado`, chip `Enviado`, `Nada na fila`, `Última sincronização: agora`, botão `Pronto` → início.
- **Reentrância:** segundo toque durante o envio é ignorado (`if(syncing) return`).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.actions` usa `calc(20px + env(safe-area-inset-bottom))`; no Android, insets do sistema, sem home indicator.
- **Offline-first em RN:** a fila e o estado de sync vivem em **`AsyncStorage`** (ou SQLite); detecção de rede real via `@react-native-community/netinfo` (no protótipo o "sem sinal" é estático); envio em background com retry quando o sinal volta.
- **Animações:** spinner/barra → `Animated`/`reanimated`; respeitar `prefers-reduced-motion` (em RN, `AccessibilityInfo.isReduceMotionEnabled`).
- **Alvos de toque:** ação 64px, "Voltar" 44px — cobrem ≥44px (iOS) e ≥48dp (Android).
- **Mapa RN:** fila → `FlatList`/`View`; status por item → `Text`; botão → `Pressable`; progresso → `View` animada; diferenças finas via `Platform.select`.

## Acessibilidade
- Estados comunicados por cor + ícone + texto (hero, chips, status dos itens).
- Copy tranquilizadora e simples (público não-técnico), explicando o comportamento offline.
- Carregamento com rótulo textual além do spinner.
- Foco visível e `prefers-reduced-motion` (camada global `app.css`).

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q12** (sincronização offline-first; fila de envio; enviar ao laticínio quando há sinal).
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.2** (heartbeat / atualização de trajeto enquanto há sinal).
