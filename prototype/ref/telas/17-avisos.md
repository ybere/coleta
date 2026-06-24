# 17 · Avisos

`screens/17-avisos.html` · Papel: **Ambos (admin/motorista)** · Fluxo: **Conta (notificações)** · Plataforma: iOS/Android (RN)

> Lista de notificações agrupadas por dia (Hoje/Ontem): conflito de coleta, coleta avulsa, convite aceito, rota reaberta e coleta enviada — cada aviso é um link que leva à tela certa. Não lidos têm marcador.

---

## Propósito
Centralizar os **avisos** do usuário num feed cronológico (pull/lista), agrupado por **Hoje** e **Ontem**. Cada item é um link que **leva diretamente à tela de resolução** correspondente (conflito → conflitos, avulsa → fila de revisão, convite → usuários, rota reaberta/enviada → histórico). Avisos não lidos exibem um marcador. Segue o modelo de notificações pull (F13).

## Navegação (de / para)
- **Chega de:** `03-inicio.html` (alvo da seta "Voltar"); `14-conta.html` (link-row "Avisos", badge `3`).
- **Vai para:**
  - `03-inicio.html` — seta "Voltar".
  - `26-conflitos.html` — aviso "Conflito de coleta".
  - `27-avulsa.html` — aviso "Coleta fora da rota".
  - `18-usuarios.html` — aviso "Convite aceito".
  - `11-historico.html` — avisos "Rota reaberta" e "Coleta enviada".

---

## Componentes

### 1. App bar — voltar + título
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Notificações` · título `Avisos`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`; foco visível (global).
- **Interação/navegação:** voltar → `03-inicio.html`.

### 2. Agrupadores de data
- **Design system:** `.section-label`.
- **Copy/dados (exemplo):** `Hoje`, `Ontem`.

### 3. Notificações (noti)
- **Propósito:** cada aviso resume um evento e leva à tela de ação.
- **Design system:** `a.noti` (bloco local; variante `.unread` com marcador `::after` verde), `.ni` (ícone, variantes de cor `.dg` perigo / `.wn` aviso / `.ok` sucesso / `.br` marca), `.nm`>`.nt` (título)/`.ns` (descrição)/`.ntime` (tempo relativo).
- **Copy/dados (exemplo):**
  - **Hoje · não lido (dg):** `Conflito de coleta` · `Rota Quinta · Oeste — João Mendes tem 2 valores. Toque para resolver.` · `há 20 min` → `26-conflitos.html`.
  - **Hoje · não lido (wn):** `Coleta fora da rota` · `120 L aguardando vínculo a um produtor.` · `há 1 h` → `27-avulsa.html`.
  - **Hoje · não lido (ok):** `Convite aceito` · `Marcos Teles entrou na equipe como Motorista.` · `há 3 h` → `18-usuarios.html`.
  - **Ontem · lido (br):** `Rota reaberta` · `A Rota Sexta · Leste foi reaberta pelo laticínio.` · `ontem, 17:30` → `11-historico.html`.
  - **Ontem · lido (ok):** `Coleta enviada` · `Rota Segunda · Norte — 1.420 L recebidos pelo laticínio.` · `ontem, 18:42` → `11-historico.html`.
- **Acessibilidade:** item inteiro é link; ícone colorido reforça a categoria (não é o único indicador — há título textual); marcador de não lido decorativo.
- **Interação/navegação:** tocar leva à tela de resolução correspondente (hrefs acima).
- **Regra de domínio:** notificações pull que levam à ação certa — ver [F13](../04-views-e-fluxos.md).

---

## Estados
- **Não lido:** `.noti.unread` com marcador verde (3 avisos de "Hoje").
- **Lido:** `.noti` sem marcador (avisos de "Ontem").
- **Categorias por cor:** perigo (conflito), aviso (avulsa), sucesso (convite aceito / coleta enviada), marca (rota reaberta).
- **Lista estática:** no protótipo não há ação de "marcar como lido" nem estado vazio explícito.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"`/`?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** lista rolável em `.body`; Android sem home indicator (`.plat-android`).
- **Alvos de toque:** ≥44px / ≥48dp — cada `.noti` é um alvo amplo; "Voltar" 44px.
- **Notificações:** o feed é pull (lista no app); push nativo (APNs/FCM) levaria ao mesmo destino por deep link. Em RN, agrupamento por data via `SectionList`.
- **Mapa RN:** lista → `SectionList` (seções Hoje/Ontem); cada aviso → `Pressable` com navegação por deep link; ícone → `View`+SVG; marcador de não lido → `View`; tempos relativos calculados no cliente; diferenças finas via `Platform.select`.

## Acessibilidade
- Cada aviso é link completo com título textual (cor não é o único indicador de categoria).
- Botão "Voltar" 44px; alvos de toque amplos.
- Foco visível por teclado (global em `app.css`); `prefers-reduced-motion` respeitado.
- Linguagem simples e orientada à ação ("Toque para resolver").

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F13** (notificações pull que levam à tela certa: conflito, avulsa, convite, rota reaberta).
