# 16 · Convite

`screens/16-convite.html` · Papel: **Ambos** (aqui exemplificado como Motorista) · Fluxo: **Acesso** · Plataforma: iOS/Android (status bar adapta via `data-platform="ios"`)

> Tela de aceite de convite para entrar numa equipe. Mostra quem está convidando (empresa + função) e confirma a identidade da pessoa (nome + empresa) antes de aceitar.

---

## Propósito
Permitir que uma pessoa convidada **entre na equipe de coleta** de um laticínio, conferindo antes os dados do convite: empresa, função e a identidade que ela assumirá. Oferece aceitar ou ignorar (caso não reconheça). É parte do fluxo de onboarding por convite (F11).

## Navegação (de / para)
- **Chega de:** link/deep-link do convite (SMS ou WhatsApp — **sem e-mail**, ver [F11](../04-views-e-fluxos.md)) — não há app bar / voltar nesta tela.
- **Vai para:**
  - `03-inicio.html` — botão "Aceitar convite".
  - **Ignorar:** o botão "Ignorar" **não tem ação ligada** no protótipo (sem `onclick`/href) — pendência: definir destino (provavelmente sair/voltar ao login `01-login.html`).

---

## Componentes

### 1. Hero — convite recebido
- **Propósito:** comunicar de forma positiva que a pessoa foi convidada.
- **Design system:** `body { background: var(--brand) }`, `.hero` (gradiente sobre `--brand`), `.statusbar.on-brand`, `.badge` (selo translúcido com ícone de pessoas).
- **Copy/dados:** título `Você foi convidado!`; sub `É só aceitar para entrar na equipe de coleta.`
- **Acessibilidade:** ícone decorativo; tom acolhedor e direto.

### 2. Cartão do convite (dentro do hero)
- **Propósito:** mostrar quem convidou e para qual função.
- **Design system:** `.invite-card` (cartão translúcido sobre o verde), `.ic` (ícone de empresa/prédio), `.t` (nome), `.s` (função).
- **Copy/dados (exemplo):** `Laticínio Boa Serra` · `Convite para **Motorista**`.
- **Acessibilidade:** texto branco sobre verde; função em negrito para destaque.

### 3. Folha branca — confirmação de identidade
- **Propósito:** confirmar como a pessoa entrará (nome + empresa) antes do aceite.
- **Design system:** `.sheet` (cartão branco); `.confirm-lead` (rótulo maiúsculo `Você entrará como`); `.id-card` > `.id-row` (linhas divididas), com `.il.person` (avatar com iniciais em `--brand`) e `.il.firm` (ícone de empresa em `--brand-wash`); `.ik` rótulo, `.iv` valor, `.is` complemento.
- **Copy/dados (exemplo):**
  - `Seu nome` → `João Mendes` · `Função: Motorista`.
  - `Empresa` → `Laticínio Boa Serra` · `São João do Leite · MG`.
- **Acessibilidade:** pares rótulo/valor claros; iniciais como avatar (decorativas).

### 4. Ação primária — Aceitar convite
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px).
- **Copy:** `Aceitar convite`.
- **Interação:** `location.href='03-inicio.html'`. (No protótipo não há gravação de papel/empresa; na implementação real, aceitar deve vincular a pessoa ao tenant e gravar o papel — o `js/chrome.js` então esconde a aba "Painel" quando `coleta.papel==='motorista'`, casando o `href` `13-painel.html`.)

### 5. Ação secundária — Ignorar
- **Propósito:** saída para quem não reconhece o convite.
- **Design system:** `.ignore-btn` (texto em `--muted`, `min-height: var(--tap)` 56px; `b` em `--fg`).
- **Copy:** `Não reconheço este convite? **Ignorar**`.
- **Interação:** **sem ação no protótipo** (pendência a definir).

---

## Estados
- **Padrão:** convite válido, dados preenchidos, aceitar/ignorar disponíveis.
- **Aceito:** vai ao Início (na implementação real: papel/empresa vinculados).
- **Ignorado:** sem comportamento implementado (pendência).
- **Variações de domínio (não no protótipo):** função poderia ser "Administrador" em vez de "Motorista" (afeta navegação/abas); convite expirado/revogado deveria ter estado de erro — documentar na implementação.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `.statusbar.on-brand` clara sobre o hero; em RN `StatusBar barStyle="light-content"` + `SafeAreaView`.
- **Áreas seguras:** sheet branca ocupa o rodapé; em RN aplicar inset inferior. Tela sem tabbar e sem home indicator.
- **Deep link:** o convite normalmente chega por link externo; em RN tratar via `Linking` / deep link, abrindo esta tela com os dados do convite resolvidos pelo backend.
- **Alvos de toque:** "Aceitar" 64px; "Ignorar" 56px (`--tap`) — acima de 44px/48dp.
- **Mapa RN:** cartão de identidade → `View`; avatar de iniciais → `Text` em círculo; botões → `Pressable`; vínculo de papel/empresa → backend + `AsyncStorage` (`coleta.papel`, empresa ativa) no lugar de `localStorage`.

## Acessibilidade
- Alvos grandes (64px/56px) adequados ao público rural.
- Confirmação explícita de identidade antes de aceitar reduz erro de convite trocado.
- Foco visível (camada global `app.css`); linguagem simples.
- **A melhorar:** ligar o botão "Ignorar" a uma ação concreta e dar feedback acessível.

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F11** (acesso por convite, telefone+OTP).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8/Q9** (multi-tenant: a pessoa entra vinculada a uma empresa; papéis motorista/admin).
