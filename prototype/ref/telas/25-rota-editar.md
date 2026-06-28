# 25 · Editar rota

**Papel:** Admin (laticínio) · **Fluxo:** Gestão (cadastros / montar rota) · **Plataforma canônica:** **Central web** (`web/`) · **App (RN):** tela dedicada

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. A edição de rota existe **nas duas plataformas**. A **web** é a **referência do padrão compartilhado**; onde o app diverge, trata-se de **inconsistência a reconciliar** (web como referência). Esta tela não tem visualizações ricas exclusivas da web.

**Implementações:**
- **Central web (implementação canônica):** **modal `#edModal` dentro de `web/rota-detalhe.html`** (lógica em `web/js/rota-detalhe.js`). Aberto pelo botão `Editar rota` do detalhe, ou já aberto em modo de criação via `rota-detalhe.html?nova=1`. É a referência do padrão.
- **App RN:** `screens/25-rota-editar.html` (+ `js/chrome.js`) — **tela própria** (não modal), aberta a partir da lista de rotas (cartão ou FAB).

> Editor do **modelo de rota**: nome, dia da semana, motorista e localidades incluídas, mais a configuração do **exame de qualidade** por teste (temperatura, alizarol, pH) com evidência e vídeo instrutivo. Um resumo mostra se o exame fica ativo ou desativado. Na web a edição é um **modal**; no app, uma **tela** com botão `Salvar rota` fixo no rodapé.

---

## Propósito
Configurar um **modelo de rota**: identidade (nome, dia, motorista) e as **localidades** que a compõem, além do **exame de qualidade** por teste. Para cada teste o admin liga/desliga, escolhe se pede **evidência** (não pedir / foto / vídeo) e associa um **vídeo instrutivo** vindo da biblioteca. Um resumo no rodapé consolida o estado: com pelo menos um teste ligado o formulário de qualidade fica **ativo**; sem nenhum, fica **desativado**. As mudanças valem só para as próximas coletas.

> **Versionamento (sem expor numeração).** Editar uma rota **versiona a composição** quando se **adiciona ou remove localidade** (a copy comunica o efeito: *"vale a partir de agora; as coletas que já foram feitas continuam como estavam"* — ver hint do componente 5). **Mudar nome, dia ou motorista NÃO versiona.** A UI **não** deve expor "versão" nem numeração — comunica-se apenas o efeito. Ver [#26 / §3.5](../03-refinamentos.md).

## Navegação (de / para)

### App RN (`screens/25-rota-editar.html`)
- **Chega de:** `24-rotas.html` (cartão de rota ou FAB "Nova rota") — botão "Voltar" retorna a ela.
- **Vai para:**
  - `24-rotas.html` — botão "Voltar" (app bar) e após salvar (toast `Rota salva` → redireciona em ~1,1 s).
  - `28-biblioteca.html?pick=<teste>&return=25-rota-editar.html` — cada linha de vídeo (`.vidpick`) para escolher/trocar o vídeo instrutivo (**deep-link com retorno**); ao voltar, o vídeo é hidratado via `localStorage` (`coleta.bib.pick.<teste>`).

### Central web (modal `#edModal` em `rota-detalhe.html`)
- **Chega de:** botão `Editar rota` do detalhe (`abrirEditar()`), ou `rota-detalhe.html?nova=1` (abre o modal já em modo de criação, título `Nova rota` e nome vazio).
- **Vai para / sai por:** `Cancelar` ou scrim ou `Esc` (`fecharEditar()`); `Salvar rota` (`salvarRota()`) **fecha o modal e dá toast `Rota salva`**, permanecendo em `rota-detalhe.html` (não navega).
  - Linha de vídeo (`.vidpick`) → `biblioteca.html` — **link direto, sem `return` nem retorno do vídeo escolhido**.

> ⚠ **Inconsistência a reconciliar (fluxo de vídeo):** no app, escolher vídeo usa **deep-link com retorno** (`28-biblioteca.html?pick=<teste>&return=25-rota-editar.html`) e hidrata o vídeo ao voltar; na web, a `.vidpick` é **link direto** para `biblioteca.html`, **sem parâmetros de retorno** — não devolve o vídeo escolhido ao modal. Reconciliar para um fluxo de escolha com retorno também na web (referência).

---

## Componentes

### 1. Cabeçalho do editor
- **Propósito:** identificar o modelo de rota em edição.
- **Web (modal):** `.modal.modal-wide` `#edModal` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="edTitle"`) com `<h3 id="edTitle">` (`Editar rota` ou `Nova rota`) + `.m-lead` (`Configurações da rota. As mudanças valem para as próximas coletas, não para as que já foram registradas.`) e scrim `#edScrim`.
- **(RN, tela):** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"` → `24-rotas.html`), `.ab-titles`, `.ab-kicker` `Modelo de rota` + `.appbar h1` `Rota Terça · Sul`.
- **Acessibilidade:** modal com foco preso e fecho por `Esc` (web); `.ab-back` com `aria-label` e foco visível (app).

### 2. Campo Nome da rota (obrigatório)
- **Propósito:** nomear a rota.
- **Design system:** `.field` > `label` (`.req`) + `.input` (`type="text"`, com `value` pré-preenchido).
- **Copy/dados (exemplo):** rótulo `Nome da rota *` · valor `Rota Terça · Sul`.
- **Acessibilidade:** rótulo associado; obrigatório (reforçar `aria-required`).

### 3. Campo Dia da semana (select)
- **Propósito:** definir em que dia a rota roda.
- **Design system:** `.field` > `label` + `.select-wrap` (`select.input` + `.chev`).
- **Copy/dados (exemplo):** rótulo `Dia da semana` · opções `Terça-feira`, `Segunda-feira`, `Quarta-feira`, `Quinta-feira`, `Sexta-feira`, `Sábado`.
- **Interação/navegação:** seleção única.
- **Regra de domínio:** rotas organizadas por dia da semana — ver [§3.5](../03-refinamentos.md).

### 4. Campo Motorista responsável (select)
- **Propósito:** atribuir o motorista titular.
- **Design system:** `.field` > `label` + `.select-wrap` (`select.input` + `.chev`) + `.field-hint`.
- **Copy/dados (exemplo):** rótulo `Motorista responsável` · opções `Antônio Silva`, `Carla Nunes`, `Marcos Teles` · hint `Um substituto pode assumir a rota quando estiver com sinal.`
- **Interação/navegação:** seleção única; o conceito titular×substituto leva ao fluxo de conflito — ver [`26-conflitos.md`](../26-conflitos.md).

### 5. Lista de localidades nesta rota
- **Propósito:** incluir/excluir localidades do modelo (montar a rota).
- **Web:** `.section-label` `Localidades nesta rota` + `.loc-grid` com botões `.loc` (selecionados com `.sel` > `.ck` checkmark) > `.lc-t`/`.lc-s`. Abaixo, hint de versionamento (ver copy).
- **(RN):** mesma lista com `.opt-card` (selecionadas com `.sel` > `.ck`) > `.oc-main` (`.oc-t`/`.oc-s`); cada card é um `<label>` alternável. (Markup divergente — `.loc` na web × `.opt-card` no app — mas mesmo comportamento.)
- **Copy/dados (exemplo):** selecionadas: `Sítio Boa Vista` (3 produtores), `Comunidade Pé de Serra` (4 produtores), `Fazenda Santa Clara` (2 produtores), `Recanto do Vale` (3 produtores), `Bairro Rural Ipê` (2 produtores); não selecionada: `Chácara Bom Retiro` (`2 produtores · adicionar`).
  - **Hint de versionamento (web):** `Adicionar ou remover localidades vale a partir de agora. As coletas que já foram feitas continuam como estavam.` — comunica o **efeito** do versionamento da composição **sem expor numeração**. (No app, o mesmo efeito é coberto pela nota geral `Mudanças valem só para as próximas coletas.` no rodapé — ver componente 9.)
- **Acessibilidade:** o `.ck` é o estado visual de seleção — expor como checkbox (`role`/`accessibilityState={{checked}}`).
- **Interação/navegação:** clique faz `toggle('sel')`; o checkmark aparece/some.
- **Regra de domínio:** montar rota = produtores incluídos via localidades — ver [F12](../04-views-e-fluxos.md) e [Q4](../02-arquitetura-e-dominio.md); **F12** = todos os produtores ativos da localidade entram automaticamente. **Versionamento:** add/remover localidade **versiona** a composição (efeito comunicado pela copy, sem numeração); mudar nome/dia/motorista **não** versiona.

### 6. Configuração do exame de qualidade (intro)
- **Propósito:** explicar como o exame por rota funciona.
- **Design system:** `.section-label.mt20` + `.q-intro` (texto auxiliar, com `<b>`).
- **Copy/dados (exemplo):** seção `Exame de qualidade` · intro `Ligue os testes que o motorista faz nesta rota. Cada teste pode pedir uma evidência e ter um vídeo que ensina como fazer.` + **`Sem nenhum teste ligado, o exame de qualidade fica desativado.`**
- **Regra de domínio:** qualidade opcional por rota — ver [Q7](../02-arquitetura-e-dominio.md).

### 7. Cartões de teste de qualidade (Temperatura · Alizarol · pH)
- **Propósito:** ligar cada teste e configurar evidência + vídeo.
- **Design system:** `.qtest` (`.on` quando ligado, expande o corpo) > `.qtest-head` (`.qh-ic` ícone, `.qh-m` > `.qh-t`/`.qh-s`, `.switch` com `input.q-on`) + `.qtest-body` (visível só quando `.on`) contendo `.qsub`, `.seg.q-evid` (botões com `aria-selected`) e `.qsub.mt` + `.vidpick` (linha de vídeo).
- **Copy/dados (exemplo):**
  - **Temperatura** (`on`, checked) — sub `Mede em °C com o termômetro` · evidência segmentada `Não pedir` (selecionado) / `Foto` / `Vídeo` · vídeo: `Escolher vídeo da biblioteca` — `Mostra ao motorista como medir` (ação `Escolher`).
  - **Teste do alizarol** (`on`, checked) — sub `Verifica se o leite está estável` · evidência `Não pedir` / `Foto` / `Vídeo` (selecionado: Vídeo) · vídeo escolhido (`.vidpick.chosen`): `Teste do alizarol passo a passo` — `MP4 · 1:12 · da biblioteca` (badge `1:12`, ação `Trocar`).
  - **pH** (desligado) — sub `Leitura com a fita medidora` · evidência `Não pedir` (selecionado) / `Foto` / `Vídeo` · vídeo: `Escolher vídeo da biblioteca` — `Mostra ao motorista como ler a fita` (ação `Escolher`).
- **Acessibilidade:** o `.switch` por teste deve ter papel/rótulo de toggle; o segmented `.seg` usa `aria-selected` (mapear para `role="radiogroup"`/`accessibilityState`); ícones decorativos.
- **Interação/navegação:**
  - Switch `.q-on` (`change`) → `toggle('on')` no `.qtest` (mostra/oculta o corpo) → `atualizaResumo()`.
  - Segmented `.q-evid` → ao clicar, zera `aria-selected` dos irmãos e marca o clicado.
  - `.vidpick` (`[data-vidrow]`, `<a>`):
    - **App:** → `28-biblioteca.html?pick=<teste>&return=25-rota-editar.html` (**deep-link com retorno**); ao voltar, lê `localStorage` `coleta.bib.pick.<teste>` e hidrata thumb/título/duração e troca a ação para `Trocar`.
    - **Web:** → `biblioteca.html` (**link direto, sem retorno**) — não devolve o vídeo escolhido ao modal (ver achado de navegação).
- ⚠ **Protótipo:** na web, `lerConfig()` (`rota-detalhe.js`) só lê o estado `on` de cada teste e **ignora evidência e vídeo**, embora a UI mostre o segmented de evidência e a linha de vídeo. No app (`screens/25`), `lerConfig()` lê `on`, `evidencia` e `video`/`videoDur`. Alinhar a web para capturar evidência e vídeo (referência).

### 8. Resumo do exame de qualidade
- **Propósito:** consolidar se o formulário de qualidade está ativo e quantos testes.
- **Design system:** `.q-summary` (`.act` verde/`--brand-wash` ou `.off` cinza/`--surface-2`) com ícone SVG + texto (`#qsum`/`#qsumTxt`). Na **web**, `atualizaResumo()` também atualiza um resumo espelhado no painel do detalhe (`#qsumPanel`/`#qsumPanelTxt`, `Ativo · 2 testes (...)`).
- **Copy/dados (exemplo):** ativo `Formulário de qualidade ativo · 2 testes (Temperatura · Alizarol)`; desativado `Exame de qualidade desativado nesta rota`.
- **Acessibilidade:** anunciar mudança via `aria-live`/`announceForAccessibility`; ícone reflete estado (check × X), não confiar só na cor.
- **Interação/navegação:** recalculado por `atualizaResumo()` a cada mudança de switch.

### 9. Ação primária — Salvar rota
- **Propósito:** gravar o modelo (incl. config de qualidade).
- **App:** `.btn.btn-primary.btn-block.btn-lg` (≥64px) em `.actions` (`env(safe-area-inset-bottom)`) + nota `.faint.center.mt8` `Mudanças valem só para as próximas coletas.`
- **Web:** `.m-actions` no rodapé do modal com `.btn.btn-secondary` `Cancelar` + `.btn.btn-primary` `Salvar rota`. O efeito de versionamento é comunicado pela `.m-lead` do topo e pelo hint de localidades (componente 5).
- **Copy/dados (exemplo):** botão `Salvar rota`.
- **Interação/navegação:**
  - **App:** `salvar()` grava `localStorage` `coleta.qual.config` (saída de `lerConfig()`) → toast `Rota salva` → `24-rotas.html` em ~1,1 s. **Persiste.**
  - **Web:** `salvarRota()` chama `lerConfig()` (sem usar o retorno), `fecharEditar()` e `window.toast('Rota salva')`. Permanece em `rota-detalhe.html`.
- ⚠ **Protótipo:** `screens/25` **persiste** em `localStorage` (`coleta.qual.config`); a **web só dá toast e fecha o modal — não persiste** a configuração. Reconciliar para que a web (referência) também grave/envie a config.

### 10. Toast de confirmação
- **Design system:** `.toast#toast` com `.show`.
- **Copy/dados (exemplo):** `Rota salva`.

---

## Estados
- **Padrão:** Temperatura e Alizarol ligados, pH desligado; resumo `ativo · 2 testes`.
- **Teste ligado:** corpo do `.qtest` expandido (`.on`) com segmented de evidência e linha de vídeo.
- **Teste desligado:** corpo oculto; não conta no resumo.
- **Vídeo escolhido × não escolhido:** `.vidpick.chosen` (thumb com play + duração, ação `Trocar`) × estado vazio (ícone de filme, ação `Escolher`).
- **Resumo ativo × desativado:** `.q-summary.act` (≥1 teste) × `.q-summary.off` (0 testes) com ícone e texto correspondentes.
- **Localidade incluída × disponível:** `.opt-card.sel` (com check) × `.opt-card` sem `.sel` (`· adicionar`).
- **Salvo:** toast `Rota salva` e redirecionamento.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.actions` usa `env(safe-area-inset-bottom)`; no Android `.plat-android` oculta `.home-indicator`.
- **Bottom sheets:** não há folha nesta tela; a escolha de vídeo abre **outra tela** (biblioteca) e retorna por deep link/`return`. Em RN, navegação por stack com parâmetros (`pick`, `return`) e retorno de valor (route params) no lugar de `localStorage`.
- **Alvos de toque:** ≥44px (HIG) e ≥48dp (Material) — botão (64px), "Voltar" (44px), switches, opt-cards e botões do segmented; garantir 48dp nos botões do `.seg` no Android.
- **Mapa RN:** selects → `Picker`/sheet via `Platform.select`; opt-cards e qtests → `Pressable`/`View` com `FlatList` se a lista crescer; switches → `Switch`; segmented → `SegmentedControl` (iOS) / segmented Material (Android); `.vidpick` → `Pressable` que navega; persistência (`coleta.qual.config`, `coleta.bib.pick.*`) → `AsyncStorage` ou, melhor, route params/estado de navegação.

## Acessibilidade
- Alvos grandes: ação primária ≥64px; "Voltar" 44px; switches e botões de evidência ≥44/48.
- Segmented com `aria-selected` (mapear para grupo de rádio acessível); estado anunciado.
- Resumo com `aria-live` e ícone que muda com o estado (não só cor).
- Opt-cards com estado de seleção exposto (`checked`).
- Foco visível por teclado (camada global em `app.css`); linguagem simples (público não-técnico).

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q7** (módulo de qualidade opcional, por rota), **Q4** (localidades 1..N produtores).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F12** (montar rota: produtores ativos da localidade incluídos automaticamente).
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.5** (rotas por dia da semana) e **#26** (versionamento: editar a composição vale a partir de agora, coletas já feitas seguem como estavam; **sem expor numeração na UI**).
- **Modelo:** 1 motorista padrão + substituto; um motorista pode ter várias rotas. Mudar nome/dia/motorista **não** versiona; add/remover localidade **versiona** a composição.
- Biblioteca de vídeos: [`28-biblioteca.html`](../../screens/28-biblioteca.html); lista de rotas: [`24-rotas.md`](24-rotas.md); conflito titular×substituto: [`26-conflitos.md`](26-conflitos.md).
