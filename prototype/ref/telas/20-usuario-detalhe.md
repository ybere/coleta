# 20 · Editar pessoa

`screens/20-usuario-detalhe.html` · Papel: **Admin (laticínio)** · Fluxo: **Gestão** · Plataforma: iOS/Android (RN)

> Detalhe de um usuário da empresa: cabeçalho com avatar/telefone/status, toggles de papéis (Motorista/Admin), reenviar convite e desativar (mantendo histórico).

---

## Propósito
Editar o acesso de uma pessoa já existente: ligar/desligar os **papéis** Motorista e Admin, **reenviar** o convite por SMS/WhatsApp e **desativar** o usuário (bloqueia acesso, preserva o histórico). Mudanças confirmadas com "Salvar alterações".

## Navegação (de / para)
- **Chega de:** `18-usuarios.html` (qualquer `.row` da lista).
- **Vai para:**
  - `18-usuarios.html` — `.ab-back` (Voltar) e após `salvar()` (redireciona ~1,1 s depois do toast).

---

## Componentes

### 1. App bar — voltar + título
- **Design system:** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"`), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy:** kicker `Usuário` · título `Editar pessoa`.
- **Interação/navegação:** Voltar → `18-usuarios.html`.

### 2. Cabeçalho do usuário (uhead)
- **Propósito:** identificar a pessoa e seu status de acesso.
- **Design system:** `.uhead` customizado com `.avatar` 64px (iniciais), `.nm` (nome, display), `.ph.num` (telefone tabular) e chip `.chip.ok` com `.dot` (status).
- **Copy/dados (exemplo):** avatar `CN` · nome `Carla Nunes` · telefone `+55 (34) 9 9550-1180` · status `Ativa`.
- **Acessibilidade:** telefone com tabular-nums; status por chip textual.

### 3. Papéis nesta empresa (toggles)
- **Propósito:** ligar/desligar cada papel independentemente.
- **Design system:** `.section-label` `Papéis nesta empresa`; dois `.toggle-row` (cada um com `.tr-ic` ícone, `.tr-main`>`.tr-t`/`.tr-s`, `.switch` com `input[type=checkbox]` + `.track`).
- **Copy/dados (exemplo):**
  - Motorista — `Faz a coleta no campo` · switch **ligado** (`checked`).
  - Admin — `Gerencia rotas, dados e correções` · switch desligado.
- **Acessibilidade:** switch é checkbox real com `label`; no app real expor `accessibilityRole="switch"` + estado.
- **Regra de domínio:** papéis acumuláveis admin/motorista — ver [Q9](../02-arquitetura-e-dominio.md).

### 4. Ações (link-rows)
- **Propósito:** reenviar convite e desativar o usuário.
- **Design system:** `.section-label` `Ações`; `.list-group` com dois `.link-row`:
  - Reenviar — `.lr-ic` (envio) + `.lr-m`>`.lr-t`/`.lr-s` + `.lr-go` (chevron).
  - Desativar — `.link-row.danger-row` com `.lr-ic` em `--danger-wash`/`--danger` (lixeira); **sem** chevron `.lr-go`.
- **Copy/dados (exemplo):**
  - `Reenviar convite` · `Por SMS ou WhatsApp`.
  - `Desativar usuário` · `Mantém o histórico, bloqueia o acesso`.
- **Interação/navegação:** Reenviar → `reenviar()` mostra toast `Convite reenviado` (sem navegar); Desativar → no protótipo `return false` (sem confirmação) — implementar guarda/confirmação no app real.
- **Regra de domínio:** desativar preserva histórico (não exclui) — coerente com correção/auditoria do laticínio ([§3.1](../03-refinamentos.md)).

### 5. Ação primária — Salvar alterações
- **Design system:** bloco `.actions` (padding com `env(safe-area-inset-bottom)`); `.btn.btn-primary.btn-block.btn-lg`.
- **Copy:** `Salvar alterações`.
- **Interação/navegação:** `salvar()` mostra `.toast` `Alterações salvas` e redireciona para `18-usuarios.html` após ~1,1 s.

### 6. Toast
- **Design system:** `.toast` (`#toast`), classe `.show` (~1,6 s para reenviar; salvar redireciona).
- **Copy:** `Convite reenviado` / `Alterações salvas`.

---

## Estados
- **Padrão:** usuário ativo, Motorista ligado, Admin desligado.
- **Status do usuário:** chip `.ok` "Ativa" no cabeçalho (esperado: variação "Desativada" / "Convite enviado").
- **Toggles:** cada papel liga/desliga independentemente.
- **Reenviar:** toast de confirmação, permanece na tela.
- **Desativar (esperado):** deve pedir confirmação e mudar o status — no protótipo não há efeito.
- **Salvar:** toast + redirecionamento para a lista.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `[data-statusbar]` via `data-platform` (`ios`) / `?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** bloco `.actions` usa `env(safe-area-inset-bottom)`; em RN, `useSafeAreaInsets()`.
- **Sem tab bar:** tela de pilha; usa `.ab-back`.
- **Switches:** `.switch` → `Switch` nativo do RN (`Platform.select` para estilizar; iOS verde × Material track).
- **Ação destrutiva:** "Desativar" em RN deve usar `Alert`/bottom sheet de confirmação (`ActionSheetIOS` destrutivo no iOS).
- **Alvos de toque:** `.ab-back` 44px; toggle-rows e link-rows amplos; botão `.btn-lg` ≥64px — cobrem 44px/48dp.
- **Mapa RN:** cabeçalho → `View`/`Text`; papéis → `Switch`; ações → `Pressable`/`List`; reenviar → deep link SMS/WhatsApp; persistência → `AsyncStorage`/API; diferenças finas via `Platform.select`.

## Acessibilidade
- `.ab-back` com `aria-label="Voltar"`.
- Switches com label associado; ação destrutiva sinalizada por cor (`--danger`) e texto.
- Foco visível por teclado (camada global `app.css`); alvos amplos.
- Linguagem simples; subtítulos explicam o efeito de cada ação.

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8** multi-tenant (`company_id`), **Q9** papéis admin/motorista (mesmo usuário pode ser os dois).
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.1** preservação de histórico / poderes de correção do laticínio.
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C5** gestão de usuários da própria companhia.
- Telas relacionadas: [`18-usuarios.md`](18-usuarios.md), [`19-usuario-novo.md`](19-usuario-novo.md).
