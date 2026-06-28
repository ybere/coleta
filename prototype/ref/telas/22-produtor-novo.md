# 22 · Novo produtor

Papel: **Admin** · Fluxo: **Gestão (cadastros)** · Plataforma: **app (RN, `screens/22-produtor-novo.html`) + Central web (`web/produtores.html`)**

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. O cadastro/edição de produtor existe **nas duas plataformas**. A **web** é a **referência do padrão compartilhado**; onde o app diverge, é **inconsistência a reconciliar** (web como referência), não algo a descartar. Diferença de forma: no app é uma **tela cheia** (push); na web é o **modal `#prodModal`** (mesmo componente para Novo e Editar — ver tela [21](21-produtores.md)).

**Implementações:**
- **Central web (implementação canônica):** modal `#prodModal` em `web/produtores.html`, lógica em `web/js/produtores.js` (`abrirProd()` / `editarProd()` / `salvarProd()`). Campos: nome, localidade, telefone, toggle ativo.
- **App RN:** `screens/22-produtor-novo.html` — formulário em página cheia com os mesmos campos.

> Formulário simples de cadastro de produtor: nome, localidade, telefone opcional e o ajuste de produtor ativo. Não expõe campo de código/ID.

---

## Propósito
Cadastrar um novo produtor vinculado a uma **localidade** existente. Captura o mínimo: nome (obrigatório), localidade (obrigatória, escolhida de uma lista pronta), telefone (opcional) e o estado **ativo** — que determina se o produtor entra automaticamente nas rotas da localidade. O sistema **não** mostra nem pede um código/ID — a identidade é o próprio nome dentro da localidade.

### Canônico de validação
Como **um produtor pertence a uma única localidade** ([Q4](../02-arquitetura-e-dominio.md)), o comportamento canônico é:
- **Nome obrigatório** — não salvar sem nome (validar e bloquear).
- **Localidade obrigatória** — todo produtor precisa pertencer a uma localidade.
- **Telefone opcional**; **ativo** ligado por padrão.

> ⚠ **Inconsistência a reconciliar (web como referência).** O **modal web** **valida o nome** (`salvarProd()` → toast `Informe o nome do produtor` e bloqueia), mas **não marca a Localidade como obrigatória** (label sem `.req`). O **app/doc** marcam **Localidade com `*` (obrigatória)** mas dizem *"validação não implementada"*. O canônico unifica os dois lados: **Localidade obrigatória (marcar `*`) + validar o nome** em ambas as plataformas. Hoje, **a web diverge** em marcar/validar a localidade e **o app diverge** em validar o nome.

## Navegação (de / para)
- **Chega de:** `21-produtores.html` (lista de produtores, ação de adicionar).
- **Vai para:**
  - `21-produtores.html` — botão "Voltar" (app bar) e após salvar (toast "Produtor salvo" → redireciona em ~1,1 s).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a etapa e permitir recuar sem salvar.
- **Design system:** `.appbar`, `.ab-back` (44px), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Cadastro` · título `Novo produtor`.
- **Acessibilidade:** `.ab-back` com `aria-label="Voltar"`; ícone chevron SVG 24px; foco visível (camada global `app.css`).
- **Interação/navegação:** voltar → `21-produtores.html`.

### 2. Campo Nome do produtor (obrigatório)
- **Propósito:** identificar o produtor.
- **Design system:** `.field` > `label` (com `.req` no asterisco) + `.input` (`type="text"`).
- **Copy/dados (exemplo):** rótulo `Nome do produtor *` · placeholder `Ex.: Maria das Graças`.
- **Acessibilidade:** rótulo associado ao campo; o `*` (`.req`) marca obrigatoriedade — reforçar com `aria-required` em RN.
- **Interação/navegação:** entrada de texto; **obrigatório para salvar** (canônico). Na **web** isso já vale: `salvarProd()` bloqueia e mostra `Informe o nome do produtor`. ⚠ **Inconsistência a reconciliar:** no **app** a validação ainda não está implementada — alinhar ao canônico (validar o nome).

### 3. Campo Localidade (obrigatório, select)
- **Propósito:** vincular o produtor a um ponto de parada da rota — **cada produtor pertence a uma única localidade** ([Q4](../02-arquitetura-e-dominio.md)).
- **Design system:** `.field` > `label` (`.req`) + `.select-wrap` (`select.input` + `.chev`) + `.field-hint`. No modal web: `#prodLoc` (mesmo `.select-wrap`).
- **Copy/dados (canônico):** rótulo `Localidade *` · opções `Sítio Boa Vista`, `Comunidade Pé de Serra`, `Fazenda Santa Clara`, `Recanto do Vale`, `Bairro Rural Ipê` · hint `Uma localidade pode ter um ou vários produtores.`
- **Acessibilidade:** chevron decorativo (`.chev`, SVG 18px); o `<select>` nativo já é acessível — em RN usar Picker/sheet com rótulo.
- **Interação/navegação:** seleção de uma localidade existente; o cadastro de novas localidades é feito em [`23-localidades.md`](../23-localidades.md) (não cria localidade aqui).
- **Regra de domínio:** localidade tem 1..N produtores e produtor pertence a **uma** localidade — ver [Q4](../02-arquitetura-e-dominio.md). Não existe rótulo de "tanque comunitário/próprio".
- ⚠ **Inconsistência a reconciliar:** o **modal web** **não marca** a Localidade como obrigatória (label `Localidade` sem `.req`); o canônico (e o app) a marcam com `*`. Alinhar a web ao canônico (label obrigatória + impedir salvar sem localidade).

### 4. Campo Telefone (opcional)
- **Propósito:** contato do produtor.
- **Design system:** `.field` > `label` + `.input.num` (`type="tel"`, `inputmode="numeric"`).
- **Copy/dados (exemplo):** rótulo `Telefone (opcional)` · placeholder `(34) 9 9999-9999`.
- **Acessibilidade:** `inputmode="numeric"` abre teclado numérico; campo opcional sem `.req`.
- **Interação/navegação:** entrada de telefone; não bloqueia o salvamento.

### 5. Toggle Produtor ativo
- **Propósito:** definir se o produtor entra automaticamente nas rotas da localidade.
- **Design system:** `.toggle-row` (`.tr-main` > `.tr-t`/`.tr-s`) + `.switch` (`input[type=checkbox]` + `.track`).
- **Copy/dados (exemplo):** título `Produtor ativo` · sub `Entra automaticamente nas rotas da localidade` · estado padrão `checked` (ativo).
- **Acessibilidade:** o `.switch` deve ter papel de toggle (`role="switch"`/`accessibilityRole` em RN) e rótulo associado; alvo do switch dentro de `.toggle-row` (≥44px).
- **Interação/navegação:** liga/desliga; não há confirmação. Inativar é a alternativa ao soft delete — ver [Q16](../02-arquitetura-e-dominio.md).

### 6. Ação primária — Salvar produtor
- **Propósito:** gravar o cadastro.
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px), dentro de `.actions` com `padding-bottom: calc(20px + env(safe-area-inset-bottom))`.
- **Copy/dados (exemplo):** botão `Salvar produtor`.
- **Acessibilidade:** alvo ≥64px (cobre HIG 44px e Material 48dp).
- **Interação/navegação:**
  - **App:** `salvar()` → toast `Produtor salvo` (`.toast#toast` com `.show`) → `21-produtores.html` após ~1,1 s.
  - **Web (referência):** `salvarProd()` → **valida o nome** (vazio = `Informe o nome do produtor`, foco no campo, sem fechar); válido → fecha o modal e toast `Produtor salvo` (novo) ou `Produtor atualizado` (edição).

### 7. Toast de confirmação
- **Propósito:** feedback de sucesso.
- **Design system:** `.toast` (id `toast`), classe `.show`.
- **Copy/dados (exemplo):** `Produtor salvo`.
- **Acessibilidade:** anunciar como região de status (`aria-live="polite"`); em RN usar `AccessibilityInfo.announceForAccessibility`.

---

## Estados
- **Padrão:** formulário vazio, toggle "Produtor ativo" ligado.
- **Validação (canônico):** salvar sem nome bloqueia com toast `Informe o nome do produtor` (já vale na web; ⚠ a reconciliar no app). Localidade obrigatória pelo canônico.
- **Edição (web):** mesmo modal aberto por `editarProd()`, título `Editar produtor`, botão `Salvar alterações`, campos pré-preenchidos a partir da linha.
- **Preenchido:** nome + localidade selecionada; telefone opcional.
- **Salvo:** toast `Produtor salvo`/`Produtor atualizado` (web fecha modal; app redireciona para a lista).
- **Inativo (variação):** toggle desligado → produtor **não** entra automaticamente nas rotas (relação direta com F12).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.actions` usa `env(safe-area-inset-bottom)` (home indicator iOS); no Android, insets do sistema e **sem** home indicator (`.plat-android` oculta `.home-indicator`).
- **Bottom sheets:** não há nesta tela (formulário em página cheia).
- **Alvos de toque:** ≥44px (HIG) e ≥48dp (Material) — botão (64px), `.ab-back` (44px) e o switch atendem.
- **Mapa RN:** campos → `TextInput`; select de localidade → `Picker`/`Modal` ou `@gorhom/bottom-sheet` (no iOS um action sheet/wheel, no Android um menu Material via `Platform.select`); toggle → `Switch`; botão → `Pressable`; toast → componente próprio com `AccessibilityInfo`. Persistência do protótipo é apenas navegação; em produção, gravar via API.

## Acessibilidade
- Alvos grandes: ação primária ≥64px; "Voltar" 44px.
- Rótulos associados a cada campo; obrigatórios marcados com `.req` (reforçar com `aria-required`/`accessibilityRequired`).
- `inputmode="numeric"` no telefone para teclado adequado.
- Switch com papel e rótulo de toggle; estado anunciado.
- Foco visível por teclado (camada global em `app.css`); linguagem simples (público não-técnico).

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q4** (produtor pertence a **uma** localidade; localidade tem 1..N produtores; não há tanque comunitário/próprio), **Q16** (exclusão/soft delete; inativar como alternativa).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F12** montar rota: todos os produtores **ativos** da localidade entram automaticamente (o toggle "ativo" deste cadastro é o que decide essa entrada).
- Localidades de origem: [`23-localidades.md`](../23-localidades.md).

> ⚠ **Protótipo (dado a unificar).** O select de localidade usa *Sítio Boa Vista · Comunidade Pé de Serra · Fazenda Santa Clara · Recanto do Vale · Bairro Rural Ipê*, enquanto a busca global (`web/shell.js`) e o percurso (`web/js/percurso-data.js`) usam *Boa Serra · Cristais · Aguanil* — dois universos de localidades no protótipo, a unificar quando houver fonte real (não corrigir o HTML agora).
