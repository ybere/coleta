# 15 · Meus dados

`screens/15-meus-dados.html` · Papel: **Ambos (admin/motorista)** · Fluxo: **Conta** · Plataforma: iOS/Android (RN)

> Edição dos dados pessoais: foto, nome, telefone (com aviso de que é o login) e idioma. Salvar volta para a Conta.

---

## Propósito
Permitir ao usuário **editar seus dados pessoais**: nome completo, telefone e idioma (além de trocar a foto). O telefone traz um aviso explícito de que **é por ele que se entra no app** — se mudar, o código de verificação vai para o número novo. É uma sub-tela da Conta.

## Navegação (de / para)
- **Chega de:** `14-conta.html` (seta "Voltar" e link-row "Meus dados").
- **Vai para:**
  - `14-conta.html` — seta "Voltar" e após salvar (`location.href` após o toast, ~1,1 s).

---

## Componentes

### 1. App bar — voltar + título
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Conta` · título `Meus dados`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`; foco visível (global).
- **Interação/navegação:** voltar → `14-conta.html`.

### 2. Foto (avatar + trocar)
- **Propósito:** alterar a foto de perfil.
- **Design system:** bloco local `.photo` com `.avatar` (iniciais, gradiente de marca) e um `button` (`Trocar foto`).
- **Copy/dados (exemplo):** `AS` · botão `Trocar foto`.
- **Acessibilidade:** botão como alvo de toque (sem ação real no protótipo).

### 3. Campo Nome
- **Design system:** `.field` com `label[for="nome"]` e `.input` (`#nome`).
- **Copy/dados (exemplo):** rótulo `Nome completo` · valor `Antônio Silva`.
- **Acessibilidade:** `label[for]` associado ao input.

### 4. Campo Telefone (com aviso de login)
- **Propósito:** editar o telefone, que é a credencial de acesso.
- **Design system:** `.field` com `label[for="tel"]`, `.input.num` (`#tel`, `type="tel"` `inputmode="numeric"`) e `.field-hint`.
- **Copy/dados (exemplo):** rótulo `Telefone` · valor `(34) 9 8123-4567` · hint `É por ele que você entra no app. Se mudar, o código vai para o número novo.`
- **Acessibilidade:** teclado numérico (`inputmode`); número em tabular-nums; hint explica a consequência.

### 5. Campo Idioma
- **Design system:** `.field` com `label[for="idioma"]` e `.select-wrap` com `select.input` (`#idioma`) + `.chev`.
- **Copy/dados (exemplo):** rótulo `Idioma` · opções `Português (Brasil)` (padrão), `Español`.
- **Acessibilidade:** `select` nativo com rótulo associado; chevron decorativo.

### 6. Ação primária — salvar
- **Design system:** `.actions` (padding com `env(safe-area-inset-bottom)`) + `.btn.btn-primary.btn-block.btn-lg` (≥64px).
- **Copy/dados (exemplo):** `Salvar alterações`.
- **Interação/navegação:** `salvar()` mostra toast `Dados salvos` e volta para `14-conta.html`.

### 7. Toast
- **Design system:** `.toast` (`#toast`).
- **Copy/dados (exemplo):** `Dados salvos`.

---

## Estados
- **Padrão:** campos preenchidos com os dados atuais.
- **Salvo:** toast `Dados salvos` + redirect a `14-conta.html`.
- **Atenção telefone:** o hint sinaliza que alterar o telefone afeta o login (envio de novo código).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"`/`?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** rodapé `.actions` usa `env(safe-area-inset-bottom)`; Android sem home indicator (`.plat-android`).
- **Alvos de toque:** ≥44px / ≥48dp — "Voltar", "Trocar foto", campos e "Salvar alterações" (64px).
- **Mapa RN:** campos → `TextInput` (`keyboardType="phone-pad"`/`numeric` no telefone); idioma → `Picker` nativo (iOS wheel / Android dropdown); foto → `Image` + `Pressable` (image picker nativo); botão → `Pressable`; persistência → `AsyncStorage`/backend (substitui o protótipo); toast → `Snackbar`; diferenças finas via `Platform.select`.

## Acessibilidade
- `label[for]` em todos os campos; teclado numérico no telefone.
- Hint explícito sobre o impacto de mudar o telefone (login).
- Botão "Voltar" 44px; ação primária ≥64px.
- Foco visível por teclado (global em `app.css`); `prefers-reduced-motion` respeitado.
- Linguagem simples (ambos os públicos).

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q9** (identidade por telefone; o login é por telefone+OTP, por isso a alteração reenvia o código).
