# 30 · Entrar (web)

`web/login.html` · Papel: **Admin (laticínio)** · Fluxo: **Acesso** · Plataforma: **Web** (desktop-first, responsivo)

> Porta de entrada da **Central de comando** (painel web). Mesmo princípio do login do app — telefone + código (OTP), sem senha — em layout *split-screen* para desktop: painel de marca à esquerda, formulário à direita. Difere do mobile ([`01-login.md`](./01-login.md)): é só do **admin**, usa código de **6 dígitos** e entra direto no painel (sem passo de permissão de localização).

---

## Propósito
Autenticar a pessoa do laticínio **sem senha para decorar**: informa o telefone, recebe um código por SMS ou WhatsApp e digita os 6 dígitos para entrar na Central de comando. Dois passos na mesma página (telefone → código). No protótipo não há validação real do código; "Entrar" sempre leva ao painel.

## Navegação (de / para)
- **Chega de:** ponto de partida da web (sem shell/sidebar — tela pré-autenticação). Também é o destino natural de logout do painel.
- **Vai para:**
  - `painel-web.html` — após "Entrar na Central" (`entrar()`), ou automaticamente quando os 6 dígitos são preenchidos.
- **Navegação interna (mesma página):** "Receber código" troca do passo telefone para o passo OTP (`goOtp()`); "Trocar número" volta ao passo telefone (`backPhone()`).

---

## Componentes

### 1. Painel de marca (hero verde — coluna esquerda)
- **Propósito:** dar identidade e contexto do produto antes do formulário.
- **Design system:** fora do shell — `.auth` (grid 2 colunas `1.05fr .95fr`); `.auth-brand` com gradiente radial+linear sobre `--brand`; glifos decorativos SVG (`.glyphs`, `aria-hidden`); `.brandmark` (`.bm-ic` + `.bm-word`).
- **Copy/dados (exemplo):** marca `Coleta` + sub `Central de comando`; título `Toda a coleta de leite, num só painel.`; lead `Acompanhe as rotas do dia, resolva pendências e mantenha o laticínio em dia — direto do escritório.`
- **Acessibilidade:** glifos `aria-hidden="true"`; texto branco sobre verde com bom contraste; título em `--display` (Bricolage Grotesque).
- **Interação:** estático.

### 2. Provas de valor (vlist)
- **Propósito:** comunicar em 3 pontos o que a Central entrega.
- **Design system:** `.vlist` (ícone monoline `.vic` + texto); some abaixo de 880px.
- **Copy/dados:** `Rotas e motoristas ao vivo no mapa` · `Conflitos de medição resolvidos num toque` · `Produtores, litros e qualidade num só lugar`.
- **Acessibilidade:** ícones decorativos acompanham o texto.

### 3. Selo "tempo real" (rodapé do painel)
- **Propósito:** reforçar que a operação é acompanhada ao vivo.
- **Design system:** `.auth-foot` com `.live` (`.dot` pulsante via `@keyframes pulse`).
- **Copy:** `Operação em tempo real`.

### 4. Cartão do formulário — cabeçalho (coluna direita)
- **Propósito:** dizer onde a pessoa está entrando.
- **Design system:** `.auth-form` (centraliza) + `.card` (`max-width:392px`); `.eyebrow` (mono, `--brand`), `h2`, `.sub`.
- **Copy/dados:** eyebrow `Acesso do laticínio`; título `Entrar na Central`; sub `Use o seu telefone para entrar. Enviamos um código rápido — sem senha para decorar.`

### 5. Passo 1 — telefone
- **Propósito:** capturar o número no padrão BR.
- **Design system:** `.field` + `label[for=phone]`; `.phone-input` (linha 58px com `.flag` bandeira, `.ddd` `+55`, `input[type=tel][inputmode=numeric][autocomplete=tel]`), foco com `:focus-within` em `--brand`/`--brand-wash`.
- **Copy/dados (exemplo):** rótulo `Seu telefone`; bandeira `🇧🇷`; DDI `+55`; placeholder `(34) 9 9999-9999`; valor pré-preenchido `(34) 9 8123-4567` (mock).
- **Acessibilidade:** `label for="phone"`; `inputmode="numeric"`; campo alto (58px).
- **Interação:** `Enter` no campo dispara `goOtp()`.

### 6. Ajuda (helper) — como o código chega
- **Design system:** `.helper` (ícone SVG em `--brand` + texto em `--muted`, com `<b>` em `--fg`).
- **Copy:** `Vamos enviar um código por **SMS** ou **WhatsApp** para confirmar que é você.`

### 7. Ação primária — Receber código
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (58px) + seta SVG.
- **Copy:** `Receber código`.
- **Interação:** `goOtp()` — copia o número para `#sentNum`, esconde `#phoneStep` (`.hide`), mostra `#otpStep` (`.show`), foca o 1º box de OTP e inicia o contador (`startTimer()`).

### 8. Passo 2 — código (OTP, 6 dígitos)
- **Propósito:** validar a posse do número com 6 dígitos.
- **Design system:** `.otp-wrap` (oculto até `.show`, animação `fade`); `.sent-to` (`#sentNum`); `.switch-num` "Trocar número"; `.otp-boxes` centralizado com 6 `input[maxlength=1][inputmode=numeric]` (46×60px, `--display`), o 1º com `autocomplete="one-time-code"`; estados `:focus` e `.filled` em `--brand`.
- **Copy/dados (exemplo):** `Código enviado para **+55 (34) 9 8123-4567**`; `Não é você? **Trocar número**`; abaixo do botão `Reenviar código em **29s**`.
- **Acessibilidade:** cada box tem `aria-label="Dígito N do código"`; auto-avanço ao digitar; Backspace volta ao box anterior; `inputmode="numeric"`; ao focar, o conteúdo é selecionado.
- **Interação:**
  - **Colar (copy/paste):** colar em qualquer box distribui os dígitos a partir dele (`fillFrom`), ignorando separadores/espaços; foca a próxima vazia.
  - **Autofill de SMS:** quando o input recebe mais de um caractere (autofill), os dígitos são espalhados pelos boxes.
  - **Auto-entrar:** ao completar os 6 dígitos, chama `entrar()` após ~250 ms.
  - "Trocar número" → `backPhone()` (volta ao passo telefone e foca o campo).

### 9. Ação primária — Entrar na Central
- **Design system:** `.btn.btn-primary.btn-block.btn-lg`.
- **Copy:** `Entrar na Central`.
- **Interação:** `entrar()` → `painel-web.html`. No protótipo não há validação real do código.

### 10. Rodapé legal
- **Design system:** `.legal` (borda superior, texto `--faint`, links `--muted`).
- **Copy:** `Problemas para entrar? **Fale com o suporte**` · `Ao continuar, você concorda com os **Termos** e a **Privacidade**.` (links são stubs `#`).

---

## Estados
- **Passo telefone (padrão):** formulário de número visível, OTP oculto.
- **Passo OTP:** após "Receber código" — número escondido, boxes visíveis com animação de entrada; primeiro box focado; número enviado refletido em `#sentNum`.
- **Box preenchido:** classe `.filled` (borda/cor da marca); foco avança.
- **Colar/autofill:** 6 dígitos distribuídos de uma vez; se completar, entra automaticamente.
- **Contador ativo → expirado:** `29s` decrescendo até `Reenviar agora` (clicável → reinicia o contador via `startTimer`).
- **Erro (não implementado no protótipo):** sem estado de código inválido/expirado — pendência para a implementação real.

## Responsivo (web)
- **≥ 880px:** split-screen 2 colunas (marca à esquerda, formulário à direita).
- **< 880px:** coluna única — painel de marca compacto no topo (provas de valor `.vlist` ocultas), formulário abaixo (`.card` até 440px), no espírito do hero+sheet do app.
- **Tipografia/escala:** título do hero em `clamp(34px,3.4vw,46px)`; alvos confortáveis (campo 58px, botões 58px, boxes 60px) — coerente com o público.

## Acessibilidade
- `label[for]` no telefone; teclado numérico via `inputmode`.
- Boxes de OTP com `aria-label` individual (melhoria que ainda falta no mobile — ver [`01-login.md`](./01-login.md) §5).
- Foco visível por teclado (global em `app.css`); animação `fade` respeita `prefers-reduced-motion`.
- Linguagem simples ("sem senha para decorar"); alvos grandes adequados a quem opera no escritório.

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F11** (login por telefone + OTP / convite).
- [`ref/telas/01-login.md`](./01-login.md) — login mobile (motorista e admin); o login web é a variante **admin-only** desse mesmo fluxo.
- [`ref/telas/13-painel.md`](./13-painel.md) — destino após entrar (Central de comando).

> **Divergências em relação ao mobile (`01-login.md`), por decisão de superfície:** (1) **só admin** — entra direto no painel, sem o passo `02-permissao`; (2) código de **6 dígitos** (mobile usa 4); (3) layout **split-screen** em vez de hero + sheet; (4) suporte a **colar** e **autofill** do código. Se o login web passar a atender também motoristas, reavaliar a bifurcação de destino.
