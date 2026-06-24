# 01 · Entrar

`screens/01-login.html` · Papel: **Ambos** (motorista e admin) · Fluxo: **Acesso** · Plataforma: iOS/Android (status bar adapta via `data-platform="ios"`)

> Porta de entrada do app: login por telefone + código (OTP), sem senha. Dois passos na mesma tela — primeiro o número, depois os 4 dígitos do código.

---

## Propósito
Autenticar a pessoa **sem senha para decorar**: ela informa o telefone, recebe um código por SMS ou WhatsApp e digita os dígitos para entrar. Depois de entrar, o app decide entre pedir a **permissão de localização** (primeiro acesso) ou ir direto ao **Início** (se a permissão já foi decidida).

## Navegação (de / para)
- **Chega de:** ponto de partida do app (sem app bar / sem voltar). Também é o destino natural de logout (ver `14-conta.html`).
- **Vai para:**
  - `02-permissao.html` — após "Entrar", **se** `localStorage.coleta.localizacao` ainda não foi definido (primeiro acesso).
  - `03-inicio.html` — após "Entrar", **se** a localização já foi decidida antes.
- **Navegação interna (mesma tela):** "Receber código" troca do passo telefone para o passo OTP (`goOtp()`); "Trocar número" volta ao passo telefone (`backPhone()`).

---

## Componentes

### 1. Hero da marca (cabeçalho verde)
- **Propósito:** dar identidade e boas-vindas calorosas antes do formulário.
- **Design system:** fora do shell padrão — `body { background: var(--brand) }`, `.hero` com gradiente radial+linear sobre `--brand`, `.statusbar.on-brand` (status bar clara sobre fundo escuro), glifos decorativos SVG (`.glyphs`, `aria-hidden`).
- **Copy/dados (exemplo):** marca `Coleta` + sub `Leite no campo` (`.bm-word small`); título `Bom dia.` / `Vamos coletar?`; sub `Entre com o seu telefone para começar a rota de hoje.`
- **Acessibilidade:** glifos decorativos `aria-hidden="true"`; texto branco sobre verde-pasto com bom contraste; título em `--display` (Bricolage Grotesque).
- **Interação:** estático.

### 2. Folha branca (sheet) — passo 1: telefone
- **Propósito:** capturar o número de telefone no padrão BR.
- **Design system:** `.sheet` (cartão branco com cantos `30px 30px 0 0`, sobreposto ao hero); `.field` + `label[for=phone]`; `.phone-input` (linha com `.flag` bandeira, `.ddd` `+55`, `input[type=tel][inputmode=numeric]`), foco com `:focus-within` em `--brand`/`--brand-wash`.
- **Copy/dados (exemplo):** rótulo `Seu telefone`; bandeira `🇧🇷`; DDI `+55`; placeholder `(34) 9 9999-9999`; valor pré-preenchido `(34) 9 8123-4567` (mock).
- **Acessibilidade:** `label for="phone"` ligado ao input; `inputmode="numeric"` abre teclado numérico; campo alto (62px) confortável para toque.
- **Interação:** estático até o botão.

### 3. Ajuda (helper) — como o código chega
- **Propósito:** explicar que será enviado um código e que não há senha.
- **Design system:** `.helper` (ícone SVG em `--brand` + texto em `--muted`).
- **Copy:** `Vamos enviar um código por **SMS** ou **WhatsApp**. Sem senha para decorar.`
- **Acessibilidade:** linguagem simples; ícone decorativo acompanha o texto.

### 4. Ação primária — Receber código
- **Propósito:** enviar o código e avançar ao passo OTP.
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px) + seta SVG.
- **Copy:** `Receber código`.
- **Interação:** `goOtp()` — esconde `#phoneStep` (`.hide`), mostra `#otpStep` (`.show`), foca o 1º box de OTP e inicia o contador (`startTimer()`).

### 5. Passo 2 — código (OTP)
- **Propósito:** validar a posse do número com 4 dígitos.
- **Design system:** `.otp-wrap` (oculto até `.show`, animação `fade`); `.sent-to` (para quem foi); `.resend` "Trocar número"; `.otp-boxes` com 4 `input[maxlength=1][inputmode=numeric]` grandes (50×64px, `--display`), estados `:focus` e `.filled` em `--brand`.
- **Copy/dados (exemplo):** `Código enviado para **+55 (34) 9 8123-4567**`; `Não é você? **Trocar número**`; abaixo do botão `Reenviar código em **29s**`.
- **Acessibilidade:** auto-avanço entre boxes ao digitar; Backspace volta ao box anterior; `inputmode="numeric"`. **Pendência:** os boxes não têm rótulo/`aria-label` individual nem agrupamento (`role="group"`/`aria-label`) — adicionar em RN.
- **Interação:** "Trocar número" → `backPhone()`; ao preencher um box, foca o próximo; contador regressivo de 29s que ao zerar vira "Reenviar agora".

### 6. Ação primária — Entrar
- **Propósito:** confirmar o código e entrar no app.
- **Design system:** `.btn.btn-primary.btn-block.btn-lg`.
- **Copy:** `Entrar`.
- **Interação:** `entrar()` — lê `localStorage.coleta.localizacao`; se já definido → `03-inicio.html`, senão → `02-permissao.html`. No protótipo não há validação real do código.

---

## Estados
- **Passo telefone (padrão):** formulário de número visível, OTP oculto.
- **Passo OTP:** após "Receber código" — número escondido, boxes visíveis com animação de entrada; primeiro box focado.
- **Box preenchido:** classe `.filled` (borda/cor da marca) e foco avança.
- **Contador ativo → expirado:** `29s` decrescendo até `Reenviar agora`.
- **Primeiro acesso × retorno:** o destino após "Entrar" muda conforme a permissão de localização já existir ou não.
- **Erro (não implementado no protótipo):** não há estado de código inválido/expirado — documentar como pendência para a implementação real.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `.statusbar.on-brand` clara sobre o hero verde; em RN `StatusBar barStyle="light-content"` e `SafeAreaView` no topo. `data-platform="ios"` define a desenhada por `js/chrome.js`.
- **Áreas seguras:** o hero ocupa o topo (sem notch reservado explícito aqui); em RN respeitar inset superior. Esta tela **não** usa tabbar nem home indicator.
- **Teclado / OTP:** em RN usar `TextInput keyboardType="number-pad"` e `KeyboardAvoidingView` (`Platform.select` ios/android) para a sheet não ficar coberta; auto-leitura do SMS via `autoComplete="sms-otp"` (Android) / `textContentType="oneTimeCode"` (iOS).
- **Alvos de toque:** botões 64px (`.btn-lg`); boxes de OTP 50×64px; "Trocar número" é texto clicável — em RN garantir hit area ≥44px/48dp.
- **Mapa RN:** passos → estado/condicional; campo telefone e boxes → `TextInput`; persistência da decisão de localização → `AsyncStorage` (`coleta.localizacao`) no lugar de `localStorage`; envio/validação do OTP → backend real (telefone+OTP).

## Acessibilidade
- Alvos grandes adequados ao público rural: botões 64px, campo de telefone 62px, boxes de OTP 64px de altura.
- `label[for]` no telefone; teclado numérico via `inputmode`.
- Foco visível (camada global `app.css`); animação `fade` respeita `prefers-reduced-motion`.
- Linguagem simples ("Sem senha para decorar"). **A melhorar:** rótulos acessíveis para os 4 boxes de OTP.

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F11** (login por telefone + OTP / convite).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8/Q9** (multi-tenant e papéis: o mesmo login serve motorista e admin).
