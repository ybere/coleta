# 28 · Biblioteca de vídeos

**Papel:** Admin (laticínio) · **Fluxo:** Gestão (arquivos) · **Plataforma canônica:** **Central web** (`web/`) · **App (RN):** mesmo acervo + modo seleção

> **Recorte de plataforma (app × web).** O app (RN) e a Central web são **duas implementações atuais** — não há tela legada. A biblioteca de vídeos existe **nas duas plataformas** e é a tela mais **consistente** entre elas: mesmo acervo (5 vídeos, durações, tags), mesma copy de envio. A **web** é a **referência do padrão compartilhado** (gestão do acervo: ver, renomear, ver rotas que usam, remover). É **exclusivo do app** apenas o **modo seleção** (`?pick=`/botão "Usar"), que faz parte do fluxo mobile de vincular um vídeo a um teste durante a edição de rota — corretamente **ausente na web**, que é só gestão do acervo.

**Implementações:**
- **Central web (implementação canônica):** `web/biblioteca.html` + `web/css/biblioteca.css` + `web/js/biblioteca.js`. É a referência do padrão; tudo descrito em detalhe de classe/comportamento refere-se a ela, salvo quando marcado **(RN)**. Acervo em **grade de cards** (`.vgrid` › `.vcard`), busca + "Enviar vídeo" no topo (`.toolbar`), envio por modal e ações por card (Ver + kebab Renomear/Ver rotas que usam/Remover).
- **App RN:** `screens/28-biblioteca.html`. Mesmo acervo em **lista** (`.vfile`), com FAB/`.empty-up` para envio e o **modo seleção** (`?pick=`) exclusivo do app.

> Biblioteca de vídeos instrutivos reutilizáveis: busca, listagem com miniaturas/uso por rota e envio de novos vídeos. No app, quando aberta a partir da edição de rota (`?pick=`), entra em modo seleção e mostra um botão "Usar" para vincular o vídeo ao teste; na web não há esse modo (só gestão do acervo).

---

## Propósito
Centralizar os **vídeos instrutivos** (como medir temperatura, alizarol, pH, etc.) num único acervo **reutilizável por várias rotas**. Permite buscar, pré-visualizar, ver onde cada vídeo já é usado e enviar novos. A tela tem **dois modos**: navegação livre (padrão) e **seleção** (quando chega da edição de rota com `?pick=<teste>`), em que cada item ganha um botão **Usar** para vincular o vídeo ao teste e voltar.

## Navegação (de / para)
- **Chega de:** `13-painel.html` (alvo padrão da seta "Voltar"); `25-rota-editar.html` (modo seleção, via `?pick=temperatura|alizarol|ph&return=...`).
- **Vai para:**
  - `13-painel.html` — "Voltar" no modo livre.
  - `25-rota-editar.html` (ou o valor de `?return=`) — "Voltar" no modo seleção e após o "Usar".

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar o acervo e voltar.
- **Design system:** `.appbar`, `.ab-back` (`#back`), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Arquivos` · título `Biblioteca de vídeos`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`; foco visível (global).
- **Interação/navegação:** href padrão `13-painel.html`; em modo seleção o `href` é reescrito para `ret` (`?return=` ou `25-rota-editar.html`).

### 2. Barra de seleção (pickbar — condicional)
- **Propósito:** explicar o modo seleção quando se vem da edição de rota.
- **Design system:** bloco local `.pickbar` (`#pickbar`, atributo `hidden` por padrão, fundo `--brand-wash`), `.pi` (ícone), `.pm`/`.pt` (`#pickTitle`)/`.ps`.
- **Copy/dados (exemplo):** título dinâmico `Escolher vídeo para o teste de Temperatura` (ou Alizarol/pH; padrão `Escolha o vídeo instrutivo`) · sub `Toque em "Usar" para vincular ao teste. O mesmo vídeo pode servir a várias rotas.`
- **Acessibilidade:** texto explicativo do modo; oculto via `hidden` quando não aplicável.
- **Interação/navegação:** revelado só quando há query `?pick=`.

### 3. Busca
- **Propósito:** filtrar a biblioteca por nome.
- **Design system:** `.search` com ícone de lupa + `input[type=text]`.
- **Copy/dados (exemplo):** placeholder `Buscar vídeo instrutivo`.
- **Acessibilidade:** campo de texto rotulado pelo placeholder; alvo de toque do input.
- **Interação/navegação:** no protótipo a busca não filtra de fato (ver incerteza).

### 4. Contador / rótulo da lista
- **Design system:** `.section-label`.
- **Copy/dados (exemplo):** `5 vídeos · reutilizáveis nas rotas`.

### 5. Lista de vídeos (vfiles)
- **Propósito:** listar cada vídeo com miniatura, metadados e uso por rota.
- **Design system:** `#list` com itens `.vfile` (`data-id`/`data-name`/`data-dur`), miniatura `.vthumb` (variantes de cor `.t-aliz`/`.t-ph`/`.t-geral`) com `.play` e `.dur`; `.vmain` (`.vname`/`.vmeta`/`.vtags` com `.vtag` e `.vtag.idle`); `.vtrail` com `.seltick` (tick que aparece quando `.vfile.sel`). No modo seleção, recebe também o botão `.vpick` ("Usar").
- **Copy/dados (exemplo):**
  - `Como medir a temperatura do leite` · `MP4 · 14 MB · enviado 4 jun` · `0:48` · tags `Temperatura`, `2 rotas`.
  - `Teste do alizarol passo a passo` · `MP4 · 22 MB · enviado 4 jun` · `1:12` · tags `Alizarol`, `3 rotas`.
  - `Como ler o pH com a fita` · `MP4 · 11 MB · enviado 11 jun` · `0:39` · tag `Sem uso ainda` (idle).
  - `Coleta de amostra para análise` · `MP4 · 18 MB · enviado 28 mai` · `1:05` · tag `Geral` (idle).
  - `Higienização do medidor` · `MP4 · 9 MB · enviado 28 mai` · `0:52` · tag `Geral` (idle).
- **Acessibilidade:** miniaturas decorativas; duração em tabular-nums; nome com `text-wrap: pretty`.
- **Interação/navegação:** clicar no `.vfile` (modo livre) → toast `Pré-visualização do vídeo (protótipo)`. No modo seleção, o `.vpick` ("Usar") grava `localStorage.coleta.bib.pick.<teste>` com `{id,name,dur}`, marca `.sel` e volta para `ret` após ~0,85 s (toast `Vídeo vinculado ao teste de <Teste>`).

### 6. Card de envio (empty/upload)
- **Propósito:** convidar a enviar um novo vídeo ao acervo.
- **Design system:** bloco local `.empty-up` (`#uploadCard`, borda tracejada), `.ui` (ícone), `.ut`/`.us`.
- **Copy/dados (exemplo):** `Enviar um novo vídeo` · `Grave no celular ou escolha um arquivo. Fica disponível para todas as rotas.`
- **Interação/navegação:** clique → toast `Enviar vídeo do celular (protótipo)`.

### 7. FAB de envio
- **Design system:** `.fab` (`#fab`), ícone de upload.
- **Acessibilidade:** `aria-label="Enviar vídeo"`.
- **Interação/navegação:** clique → mesmo toast de envio (protótipo).

### 8. Toast
- **Design system:** `.toast` (`#toast`).
- **Copy/dados (exemplo):** `Pré-visualização do vídeo (protótipo)` / `Vídeo vinculado ao teste de <Teste>` / `Enviar vídeo do celular (protótipo)`.

---

## Estados
- **Livre (padrão):** pickbar oculta; itens com `.vtrail`/`.seltick`; clique abre pré-visualização (toast).
- **Seleção (`?pick=`):** pickbar visível com título do teste; `back` aponta para `ret`; cada item ganha botão `Usar`; ao usar, grava no `localStorage` e volta.
- **Selecionado:** `.vfile.sel` (borda/realce de marca, `.vpick` em `--brand-press`, `.seltick` visível).
- **Vídeo idle:** tag `.vtag.idle` (`Sem uso ainda` / `Geral`) para vídeos sem rota associada.

## Apresentação no painel web (admin · `web/biblioteca.html`)
No painel web o acervo é uma **grade de cards** (`.vgrid` › `.vcard`), não a lista mobile:
- **Card:** miniatura `.vthumb` (variantes `.t-aliz`/`.t-ph`/`.t-geral`) com `.play` e `.dur`; corpo `.vbody` com `.vname`, `.vmeta`, `.vtags`; rodapé `.vactions` com botão **Ver** + menu **kebab** (`.vkebab`/`.vpop`: Renomear, Ver rotas que usam, Remover).
- **Topo da view (linha única):** **busca à esquerda** (`Buscar vídeo instrutivo`) + botão de ação **Enviar vídeo à direita** (mesma linha, padrão de topo das views web). Não há banner/cartão de instruções de uso ("Estes vídeos aparecem nas rotas dos motoristas") — foi removido; o conceito de reuso por rotas vive na edição de rota (`25-rota-editar`), não como aviso fixo aqui.
- **Envio:** modal `Enviar vídeo instrutivo` (nome obrigatório + arquivo MP4), em vez do FAB/`.empty-up` do mobile.
- **Busca:** filtra o acervo por nome no cliente (`#busca` sobre `.vcard[data-name]`), com estado vazio `Nenhum vídeo encontrado com esse nome.`
- **Sem modo seleção:** o `?pick=`/pickbar é exclusivo do fluxo mobile (vinculação ao teste); o painel web é só gestão do acervo.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"`/`?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** lista rolável dentro de `.body`; FAB ancorado respeitando insets; sem home indicator no Android (`.plat-android`).
- **Alvos de toque:** ≥44px / ≥48dp — botão `Usar` (40px), itens da lista, FAB e cards cobrem o restante. (A classe `.vkebab` existe no `<style>` mas não há elemento kebab no DOM atual.)
- **Mapa RN:** lista → `FlatList` (com `data-*` virando props do item); miniatura → `View`/`Image` com overlay `Text` da duração; botões `Usar`/kebab → `Pressable`; busca → `TextInput`; estado de seleção persistido em `AsyncStorage` (substitui `localStorage.coleta.bib.pick.*`); FAB → `Pressable` flutuante; pré-visualização real usaria um player de vídeo nativo; diferenças finas via `Platform.select`.

## Acessibilidade
- FAB com `aria-label`; botão "Voltar" 44px.
- Tags e durações com bom contraste; nomes legíveis (`text-wrap: pretty`).
- Foco visível por teclado (global em `app.css`); `prefers-reduced-motion` respeitado.
- Linguagem direta para gestão.

## Regra de domínio relacionada
- Reuso de vídeos por várias rotas é o princípio do acervo (sem regra numérica específica). A vinculação ao teste alimenta a edição de rota — ver `25-rota-editar.html`.
