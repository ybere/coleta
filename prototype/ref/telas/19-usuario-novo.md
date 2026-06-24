# 19 · Convidar pessoa

`screens/19-usuario-novo.html` · Papel: **Admin (laticínio)** · Fluxo: **Gestão** · Plataforma: iOS/Android (RN)

> Formulário de convite: telefone (DDI +55), nome opcional e seleção de papéis; envia o convite por SMS ou WhatsApp com link + código que entra a pessoa na empresa.

---

## Propósito
Adicionar uma pessoa à empresa por **convite via telefone**. O admin informa o número, opcionalmente um nome, e marca um ou mais **papéis** (Motorista e/ou Admin). Ao enviar, a pessoa recebe SMS/WhatsApp com link e código; ao abrir, entra na companhia do admin (multi-tenant).

## Navegação (de / para)
- **Chega de:** `18-usuarios.html` (FAB "Convidar usuário").
- **Vai para:**
  - `18-usuarios.html` — `.ab-back` (Voltar) e após `enviar()` (redireciona ~1,3 s depois do toast).

---

## Componentes

### 1. App bar — voltar + título
- **Design system:** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"`), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy:** kicker `Novo usuário` · título `Convidar pessoa`.
- **Interação/navegação:** Voltar → `18-usuarios.html`.

### 2. Campo Telefone (obrigatório)
- **Propósito:** identificador principal do convite (canal de envio).
- **Design system:** `.field` com `label` + `.req` (`*`); componente customizado `.phone-field` (linha 56px com `.flag` bandeira 🇧🇷, `.ddd` `+55` e `input[type=tel][inputmode=numeric]`); `:focus-within` realça com `--brand` + `--brand-wash`; `.field-hint` abaixo.
- **Copy/dados (exemplo):** label `Telefone *` · placeholder `(34) 9 9999-9999` · hint `O convite vai por SMS ou WhatsApp, com um link e um código. Ao abrir, a pessoa entra na empresa.`
- **Acessibilidade:** `inputmode="numeric"` aciona teclado numérico; DDI fixo +55 (Brasil); altura 56px cobre alvo mínimo.

### 3. Campo Nome (opcional)
- **Design system:** `.field` com `label[for="nm"]` + `.input#nm` (texto).
- **Copy:** label `Nome (opcional)` · placeholder `Como você chama essa pessoa`.

### 4. Papéis nesta empresa (obrigatório, multisseleção)
- **Propósito:** definir o que a pessoa pode fazer (um ou ambos os papéis).
- **Design system:** `.field` com `label` + `.req`; dois `.opt-card[data-role]` (cada um com `.ck` check + `.oc-main`>`.oc-t`/`.oc-s`); o estado selecionado é a classe `.sel`. Por padrão **Motorista** já vem `.sel` (marcado).
- **Copy/dados (exemplo):**
  - Motorista — `Faz a coleta no campo` (pré-selecionado).
  - Admin — `Gerencia rotas, dados e correções`.
- **Acessibilidade:** cards são `label` clicáveis; seleção comunicada visualmente pelo check; no app real expor como `role="checkbox"`/`aria-checked`.
- **Interação:** clique alterna `.sel` (`o.classList.toggle('sel')`, com `preventDefault`) — multisseleção independente.
- **Regra de domínio:** papéis admin/motorista, acumuláveis — ver [Q9](../02-arquitetura-e-dominio.md).

### 5. Ação primária — Enviar convite
- **Design system:** bloco `.actions` (padding com `env(safe-area-inset-bottom)`); `.btn.btn-primary.btn-block.btn-lg` com ícone de envio (avião de papel).
- **Copy:** `Enviar convite`.
- **Interação/navegação:** `enviar()` mostra o `.toast` `Convite enviado por SMS / WhatsApp` e redireciona para `18-usuarios.html` após ~1,3 s.
- **Regra de domínio:** convite por telefone; admin convida na própria companhia — ver [F11](../04-views-e-fluxos.md), [C5](../05-revisao-de-consistencia.md).

### 6. Toast de confirmação
- **Design system:** `.toast` (`#toast`), classe `.show`.
- **Copy:** `Convite enviado por SMS / WhatsApp`.

---

## Estados
- **Padrão:** Telefone vazio, Nome vazio, **Motorista pré-selecionado**, Admin não selecionado.
- **Papéis alternando:** cada `.opt-card` ganha/perde `.sel` independentemente (pode-se marcar ambos ou — no protótipo — desmarcar todos).
- **Enviado:** toast + redirecionamento para a lista.
- **Validação (esperado):** Telefone e ao menos um papel são obrigatórios (`.req`); no protótipo `enviar()` não bloqueia campos vazios — implementar validação no app real.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `[data-statusbar]` via `data-platform` (`ios`) / `?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** bloco `.actions` usa `env(safe-area-inset-bottom)`; em RN, `useSafeAreaInsets()` para o padding inferior do botão.
- **Sem tab bar:** tela de pilha (push do FAB de Usuários); usa `.ab-back`.
- **Teclado:** `inputmode="numeric"` no telefone → teclado numérico (`keyboardType="number-pad"` em RN); evitar que o teclado cubra o botão (KeyboardAvoidingView / `Platform.select`).
- **Alvos de toque:** `.ab-back` 44px; campos 56px; botão `.btn-lg` ≥64px; opt-cards amplos — cobrem 44px/48dp.
- **Mapa RN:** campos → `TextInput`; bandeira/DDI → `Text`; papéis → `Pressable` com estado controlado; envio → integração SMS/WhatsApp (deep link `wa.me`/serviço SMS); toast → componente próprio; diferenças finas via `Platform.select`.

## Acessibilidade
- `.ab-back` com `aria-label="Voltar"`.
- Campos obrigatórios marcados com `.req` (`*`) e hint explicativo no telefone.
- Foco visível por teclado (camada global `app.css`); `:focus-within` no campo de telefone.
- Linguagem simples; explicação clara de como o convite chega.

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8** multi-tenant (`company_id`), **Q9** papéis admin/motorista (mesmo usuário pode ser os dois).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F11** convidar usuário.
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C5** admin convida usuários da própria companhia.
- Telas relacionadas: [`18-usuarios.md`](18-usuarios.md), [`20-usuario-detalhe.md`](20-usuario-detalhe.md).
