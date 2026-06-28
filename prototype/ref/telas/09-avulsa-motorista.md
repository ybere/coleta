# 09 · Coleta avulsa (motorista)

`screens/09-avulsa-motorista.html` · Papel: **Motorista** · Fluxo: **Coleta** · Plataforma: iOS/Android (status bar adapta via `data-platform`)

> Registro de uma coleta avulsa (produtor fora da rota / não cadastrado): litros inteiros + nota de identificação + geolocalização, com aviso claro de que **vai para a revisão do laticínio e ainda não conta no total**.

---

## Propósito
Capturar uma coleta que não se liga a um produtor da rota, deixando o trabalho de conferência e vínculo com o laticínio. A tela enfatiza, logo no topo, que esse registro é provisório: **não entra no total** até o laticínio revisar e associar ao produtor certo.

## Navegação (de / para)
- **Chega de:** `08-buscar-produtor.html` (atalho "Registrar coleta avulsa"; botão "Voltar" aponta para lá).
- **Vai para:**
  - `04-rota.html` — após `registrar()`, ~1,5 s depois do toast de sucesso (`setTimeout(...location.href='04-rota.html', 1500)`).
  - `08-buscar-produtor.html` — botão "Voltar" (app bar).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar o contexto "fora da rota".
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Fora da rota` · título `Coleta avulsa`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`.
- **Interação:** voltar → `08-buscar-produtor.html`.

### 2. Aviso — vai para a revisão
- **Propósito:** deixar inequívoco que a coleta é provisória e não soma no total.
- **Design system:** `.av-note` (custom local, fundo `--warn-wash`, borda âmbar, `.ni` ícone de alerta, `.nt` título, `.ns` subtítulo).
- **Copy:** `Esta coleta vai para a revisão do laticínio.` · `Ela ainda não conta no total. O laticínio confere e liga ao produtor certo depois.`
- **Regra de domínio:** avulsa não conta no total — ver [C6](../05-revisao-de-consistencia.md) e [F4](../04-views-e-fluxos.md).

### 3. Campo de litros
- **Propósito:** registrar a quantidade (inteiros).
- **Design system:** `.field` + `<label>`, `.lit-input` (custom local, 80px, input display 44px `tabular-nums`, sufixo `.unit` `L`), `.field-hint`.
- **Copy/dados (exemplo):** label `Quantos litros?` · placeholder `0` · `inputmode="numeric"` · hint `Apenas litros inteiros.`
- **Interação:** no `input`, `lit.value = lit.value.replace(/\D/g, '')` força só dígitos (litros inteiros).
- **Acessibilidade:** label associada; input gigante; teclado numérico.
- **Regra de domínio:** litros inteiros e **maior que 0** — diferente da coleta normal (Q5, onde 0 é válido), a **avulsa exige quantidade > 0**: ela existe para registrar um produtor fora da rota, e um "0" avulso não teria o que revisar. Registrar 0/vazio é bloqueado (ver Componente 6) — ver [Q5](../02-arquitetura-e-dominio.md).

### 4. Campo de identificação (nota)
- **Propósito:** ajudar o laticínio a reconhecer de quem é a coleta.
- **Design system:** `.field` + `<label>`, `textarea.input` (`#nota`), `.field-hint`.
- **Copy/dados (exemplo):** label `Quem é o produtor?` · placeholder `Anote algo que ajude o laticínio a reconhecer. Ex.: Sítio do João, vizinho do Zé.` · hint `Não precisa estar no sistema. Quem cadastra é o laticínio.`

### 5. Cartão de geolocalização
- **Propósito:** registrar onde a coleta aconteceu.
- **Design system:** `.geo-card` (custom local, `.geo-ic` pino, `.geo-m` (`.geo-t`/`.geo-s`), `.geo-ok` check verde).
- **Copy/dados (exemplo):** label `Onde você está` · `Perto da Comunidade Pé de Serra` · `Local capturado pelo GPS`.
- **Regra de domínio:** geo da coleta — ver [Q17](../02-arquitetura-e-dominio.md).

### 6. Ação primária — Registrar coleta avulsa
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px) em `.actions`.
- **Copy:** `Registrar coleta avulsa`.
- **Interação:** `registrar()` valida litros — se `0`/vazio, toast `Informe quantos litros foram coletados` e foco no campo; senão toast `Coleta avulsa registrada · N L · vai para revisão` e navega para `04-rota.html`.

### 7. Toast
- **Design system:** `.toast` (`#toast`), `.show` para exibir (~1,8 s no erro; ~1,5 s antes de navegar no sucesso).

---

## Estados
- **Padrão:** litros vazio (placeholder `0`), nota vazia, GPS confirmado.
- **Erro de validação:** litros 0/vazio → toast de aviso + foco no campo (não navega).
- **Sucesso:** toast confirmando "vai para revisão" → volta à rota.
- **GPS:** cartão fixo "Local capturado pelo GPS" (protótipo não simula falha).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.actions` usa `calc(20px + env(safe-area-inset-bottom))`; no Android, insets do sistema, sem home indicator.
- **Toast:** em RN, componente próprio ou lib (ex.: `react-native-toast-message`); no Android também existe `ToastAndroid` via `Platform.select`.
- **Alvos de toque:** litros 80px, ação 64px, "Voltar" 44px — cobrem ≥44px (iOS) e ≥48dp (Android).
- **Mapa RN:** campos → `TextInput` (`keyboardType="numeric"` / `multiline`); cartão de geo → `View` + `expo-location` real; validação no submit; navegação por `navigation.navigate('04-rota')` após timer. Diferenças finas via `Platform.select`.

## Acessibilidade
- Aviso de "vai para revisão" em destaque (cor + ícone + texto) no topo, antes da entrada de dados.
- Labels associadas a todos os campos; input de litros grande com teclado numérico.
- Mensagem de erro por toast + retorno de foco ao campo inválido.
- Linguagem simples e instrutiva nos hints e placeholders.
- Foco visível e `prefers-reduced-motion` (camada global `app.css`).

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F4** (coleta avulsa → revisão do laticínio).
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C6** (avulsa não conta no total).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q5** (litros inteiros), **Q17** (geo).
