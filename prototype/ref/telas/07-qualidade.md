# 07 · Qualidade da localidade

`screens/07-qualidade.html` · Papel: **Motorista** · Fluxo: **Coleta** · Plataforma: iOS/Android (status bar adapta via `data-platform`)

> Formulário de controle de qualidade **gerado pela configuração da rota**: mostra apenas os testes habilitados (temperatura, alizarol, pH), pede evidência (foto/vídeo) quando exigido, oferece vídeo instrutivo via ícone "?" e exibe o estado "Sem exame de qualidade" quando a rota não pede nenhum teste.

---

## Propósito
Coletar dados de qualidade do leite na parada conforme o que **o laticínio configurou para a rota** (tela 21/25). A tela é dinâmica: lê `coleta.qual.config` e renderiza só os cards ativos, anexa o botão de evidência quando obrigatória e o atalho de vídeo instrutivo quando há um vídeo associado. Quando nenhum teste está ativo, mostra o vazio e troca a ação por "Voltar à coleta".

## Navegação (de / para)
- **Chega de:** `05-localidade.html` (fluxo da parada).
- **Vai para:**
  - `05-localidade.html` — botão "Voltar" (app bar), ação "Salvar qualidade" e, no estado vazio, "Voltar à coleta".

---

## Componentes

### 1. App bar — voltar + localidade
- **Propósito:** identificar a etapa e a localidade.
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Qualidade da localidade` · título `Comunidade Pé de Serra`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`.
- **Interação:** voltar → `05-localidade.html`.

### 2. Card de Temperatura
- **Propósito:** registrar a temperatura do leite (digitável e ajustável por passos).
- **Design system:** `.qcard`, `.qhead` (`.qi` ícone, `.qt`/`.qs`), `.temp` com `.stp` (botões −/+ 56px circulares), `.reading .v` (display 52px), `.tin` (input embutido digitável), `.tbar` (gradiente azul→verde→amarelo→vermelho) + `.mk` (marcador), `.tscale` (0°/4°/8°/12°), `.chip ok`/`.chip warn`.
- **Copy/dados (exemplo):** título `Temperatura` · sub `O ideal é até 4°C` · valor `3,8 °C` · chip `Dentro do esperado` (≤4°C) ou `Acima do ideal — registrado` (>4°C).
- **Interação:**
  - `temp(±1)` ajusta em passos (arredonda a 0,1, limita 0–12).
  - input `inputmode="decimal"`, aceita vírgula; `parseT()` troca `,`→`.`; `renderT()` move o marcador (`left = c/12*100%`) e troca o chip; `blur` normaliza e clampa.
  - Sem valor → chip neutro `Digite a temperatura`.
- **Acessibilidade:** input `aria-label="Temperatura em graus Celsius"`; botões `aria-label="Diminuir"`/`"Aumentar"`; `tabular-nums`.

### 3. Card de Alizarol
- **Propósito:** registrar o resultado binário do teste do alizarol (estável × coalhou).
- **Design system:** `.qcard`, `.qhead`, `.choice2` (2 botões ≥98px), `button.ok`/`button.bad` com `aria-pressed`, `.sub`.
- **Copy/dados (exemplo):** título `Teste do alizarol` · sub `O leite ficou estável ou coalhou?` · opção 1 `Estável` / sub `leite bom` (check) · opção 2 `Coalhou` / sub `avisar o laticínio` (x). Default: `Estável` com `aria-pressed="true"`.
- **Interação:** `aliz(btn)` zera `aria-pressed` de todos e marca o clicado (seleção única).
- **Acessibilidade:** estado em `aria-pressed`; alvos grandes (≥98px); cores reforçadas por ícone + texto (não só cor).

### 4. Card de pH
- **Propósito:** registrar o pH (entrada livre).
- **Design system:** `.qcard`, `.qhead` (só `.qt`, sem subtítulo), `.ph-input input` (56px, `inputmode="decimal"`, placeholder `6,7`).
- **Copy/dados (exemplo):** título `pH` · placeholder `6,7`.
- **Estado padrão:** **desabilitado** na config default (`ph.on:false`) — não aparece a menos que a rota o ative.
- **Acessibilidade:** input numérico decimal; foco com anel `--brand-wash`.

### 5. Atalho de vídeo instrutivo (ícone "?")
- **Propósito:** ensinar como fazer o teste, sob demanda, sem poluir o card.
- **Design system:** `.qhelp` (botão circular 36px à direita do `.qhead`, ícone de interrogação), injetado por JS só quando `cfg[test].video` existe.
- **Copy/dados (exemplo):** `aria-label="Como fazer este teste"`, `title="Como fazer"`. No default, só o alizarol tem vídeo (`Teste do alizarol passo a passo`, `1:12`).
- **Interação:** `abrirVideo(c.video)` abre o bottom sheet do player.
- **Acessibilidade:** alvo 36px com rótulo acessível; discreto mas alcançável.

### 6. Captura de evidência (foto/vídeo)
- **Propósito:** anexar prova do teste quando o laticínio exige.
- **Design system:** `.evid` (faixa tracejada ≥58px, ícone `.vi`, texto `.evtxt`, selo `.req`), `.evid.recorded` (vira sólida verde `--ok`), injetada por JS no `[data-slot-evid]` quando `cfg[test].evidencia !== 'nenhuma'`.
- **Copy/dados (exemplo):** foto → `Tirar foto do teste` / selo `obrigatório`; vídeo → `Gravar vídeo do teste` / `obrigatório`. Após capturar → `Foto anexada` / `Vídeo gravado · 6s`, ícone check, selo `pronto`.
- **Interação:** `toggleEvid(el, foto)` alterna o estado gravado (no protótipo é toggle simulado).
- **Acessibilidade:** ícone + texto + selo (estado redundante além da cor); alvo ≥58px.

### 7. Estado vazio — sem exame
- **Propósito:** comunicar que a rota não exige qualidade.
- **Design system:** `.q-empty` (`.ei` ícone, `h2`, `p`), exibido quando `ativos === 0`.
- **Copy:** `Sem exame de qualidade` · `Esta rota não pede nenhum teste de qualidade. É só registrar a coleta normalmente.`
- **Interação:** a ação primária é substituída por `Voltar à coleta` → `05-localidade.html`.

### 8. Ação primária — Salvar qualidade
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px) em `.actions` (`#actions`).
- **Copy:** `Salvar qualidade` (ou `Voltar à coleta` no estado vazio).
- **Interação:** `location.href='05-localidade.html'`.

### 9. Bottom sheet — player do vídeo instrutivo
- **Propósito:** reproduzir o passo a passo do teste.
- **Design system:** `.bsheet-scrim` (`#scrim`), `.bsheet` (`#vsheet`, `.grab`), `.player` (16:9 com `.pbtn` play), `h3` (`#vTitle`), `.bs-lead` (`#vSub`), `.bs-actions` + `.btn.btn-secondary.btn-block`.
- **Copy/dados (exemplo):** título dinâmico (ex.: `Teste do alizarol passo a passo`) · lead `Veja o passo a passo antes de fazer o teste.` · botão `Fechar`.
- **Interação:** `abrirVideo()` adiciona `.open` ao scrim+sheet; `fecharVideo()` remove; clique no scrim fecha.

### 10. Toast (infra)
- **Design system:** `.toast` (`#toast`) presente no markup; não acionado por script nesta tela.

---

## Estados
- **Renderização dinâmica:** cards `temperatura`/`alizarol`/`ph` começam `hidden`; só aparecem se `cfg[test].on`. Config vem de `localStorage.coleta.qual.config` (fallback `DEFAULT_CFG`: temperatura on, alizarol on+vídeo, pH off).
- **Temperatura:** dentro do esperado (≤4°C, chip ok) × acima do ideal (>4°C, chip warn, ainda registrado) × sem valor (chip neutro).
- **Alizarol:** estável (ok) × coalhou (bad) — seleção única.
- **Evidência:** pendente (`obrigatório`) × capturada (`pronto`, verde).
- **Vazio:** nenhum teste ativo → "Sem exame de qualidade" + ação "Voltar à coleta".
- **Player:** fechado × aberto (bottom sheet).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.actions` usa `calc(20px + env(safe-area-inset-bottom))`; `.body` com `overflow-x:hidden`. No Android, insets do sistema, sem home indicator.
- **Bottom sheet (player):** nas duas plataformas; em RN, `@gorhom/bottom-sheet` ou `Modal`; o player real seria `expo-av`/`react-native-video`.
- **Captura de evidência:** em RN, `expo-image-picker`/`expo-camera` (foto e vídeo) substituem o toggle simulado.
- **Config da rota:** `localStorage.coleta.qual.config` → **`AsyncStorage`** em RN; renderização condicional dos testes via `.map`/`Platform.select` e componentização por tipo de teste.
- **Alvos de toque:** botões −/+ 56px, opções alizarol ≥98px, ação 64px, "?" 36px, evidência ≥58px — cobrem ≥44px (iOS) e ≥48dp (Android); atenção ao "?" 36px (limítrofe no Android — ampliar a hit area com `hitSlop`).
- **Mapa RN:** cards → `View`; valor/labels → `Text`; inputs → `TextInput` (`keyboardType="decimal-pad"`); barra de temperatura → `View` animada; listas/escalas → `View`/`FlatList`.

## Acessibilidade
- Estados redundantes (ícone + texto + cor) em alizarol e evidência — não dependem só de cor.
- `aria-pressed` (alizarol), `aria-label` em inputs e botões −/+ e no "?".
- Inputs decimais com vírgula (locale pt-BR) e `tabular-nums`.
- Alvos grandes; foco visível e `prefers-reduced-motion` (camada global `app.css`).
- Linguagem simples ("O leite ficou estável ou coalhou?", "Veja o passo a passo antes de fazer o teste").

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q7** (qualidade opcional, configurada por rota; testes, evidência e vídeo instrutivo).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — fluxo de coleta da parada (qualidade vinculada à localidade).
