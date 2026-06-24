# 23 · Localidades

`screens/23-localidades.html` · Papel: **Admin** · Fluxo: **Gestão (cadastros)** · Plataforma: iOS/Android (RN)

> Lista as localidades (pontos de parada da rota) com a contagem de produtores de cada uma. Criar nova localidade acontece em um bottom sheet acionado pelo FAB.

---

## Propósito
Dar uma visão geral das **localidades** cadastradas — cada uma é um ponto de parada da rota e pode ter um ou vários produtores. Permite criar uma nova localidade por meio de uma folha inferior (bottom sheet) com nome e endereço/referência. Não há rótulo de tanque (comunitário/próprio); localidade é só o ponto de parada.

## Navegação (de / para)
- **Chega de:** `13-painel.html` (painel do admin) — botão "Voltar" leva de volta a ele.
- **Vai para:**
  - `13-painel.html` — botão "Voltar" (app bar).
  - Permanece na própria tela ao criar: o bottom sheet salva, fecha e mostra toast (sem navegar).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a seção e permitir recuar.
- **Design system:** `.appbar`, `.ab-back` (44px), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Cadastros` · título `Localidades`.
- **Acessibilidade:** `.ab-back` com `aria-label="Voltar"`; foco visível (camada global `app.css`).
- **Interação/navegação:** voltar → `13-painel.html`.

### 2. Rótulo de contagem
- **Propósito:** mostrar quantas localidades existem.
- **Design system:** `.section-label`.
- **Copy/dados (exemplo):** `5 localidades`.
- **Acessibilidade:** cabeçalho de seção; pode ser anunciado com `accessibilityRole="header"` em RN.

### 3. Lista de localidades (linhas)
- **Propósito:** listar cada localidade com a contagem de produtores.
- **Design system:** `.row` > `.r-lead` (ícone de pino de mapa, SVG 20px; cor sobrescrita inline para wash verde/`--brand`) + `.r-main` (`.r-title`/`.r-sub`).
- **Copy/dados (exemplo):**
  - `Sítio Boa Vista` — `3 produtores`
  - `Comunidade Pé de Serra` — `4 produtores`
  - `Fazenda Santa Clara` — `2 produtores`
  - `Recanto do Vale` — `3 produtores`
  - `Bairro Rural Ipê` — `2 produtores`
- **Acessibilidade:** ícone `.r-lead` decorativo; cada linha deve ser um item legível como "nome, N produtores". No protótipo as linhas **não** são links/clicáveis (sem destino).
- **Interação/navegação:** estática neste protótipo (sem detalhe de localidade).
- **Regra de domínio:** localidade com 1..N produtores — ver [Q4](../02-arquitetura-e-dominio.md).

### 4. FAB — Nova localidade
- **Propósito:** abrir o formulário de criação.
- **Design system:** `.fab` (botão flutuante, ícone "+" SVG 26px).
- **Copy/dados (exemplo):** `aria-label="Nova localidade"`.
- **Acessibilidade:** `aria-label` presente; alvo do FAB cobre 44px/48dp.
- **Interação/navegação:** `openSheet()` → abre scrim + bottom sheet de criação.

### 5. Bottom sheet — Nova localidade
- **Propósito:** capturar nome e endereço/referência de uma nova localidade.
- **Design system:** `.bsheet-scrim#scrim` + `.bsheet#sheet` (`role="dialog"`, `aria-modal="true"`) > `.grab`, `h3`, `.bs-lead`, dois `.field` (segundo com `.mt16`) e botão.
- **Copy/dados (exemplo):** título `Nova localidade` · lead `Um ponto de parada da rota. Pode ter um ou vários produtores.` · campo 1 `Nome *` (placeholder `Ex.: Recanto do Vale`) · campo 2 `Endereço / referência` (placeholder `Estrada, km, ponto de referência`) · botão `Salvar localidade`.
- **Acessibilidade:** `role="dialog"`/`aria-modal`; foco deve mover para a folha ao abrir e voltar ao FAB ao fechar; `.grab` é alça decorativa. Em RN gerenciar foco e fechar por gesto/scrim.
- **Interação/navegação:** scrim (`onclick=closeSheet()`) fecha; `salvar()` fecha a folha e dispara toast `Localidade criada` (não navega).
- **Regra de domínio:** "pode ter um ou vários produtores" — sem rótulo de tanque; ver [Q4](../02-arquitetura-e-dominio.md).

### 6. Botão Salvar localidade
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px), dentro do bottom sheet.
- **Copy/dados (exemplo):** `Salvar localidade`.
- **Interação/navegação:** `salvar()` → `closeSheet()` + toast.

### 7. Toast de confirmação
- **Design system:** `.toast#toast` com `.show` (auto-some em ~1,5 s).
- **Copy/dados (exemplo):** `Localidade criada`.
- **Acessibilidade:** anunciar como `aria-live="polite"`/`announceForAccessibility`.

---

## Estados
- **Padrão:** lista com 5 localidades; bottom sheet fechado.
- **Folha aberta:** scrim + sheet com `.open`; foco no formulário.
- **Criada:** folha fecha, toast `Localidade criada` aparece e some sozinho; lista permanece (no protótipo não há re-render com o novo item).

## Apresentação no painel web (admin · `web/localidades.html`)
No painel web, **Localidades** é um item próprio da navegação lateral (separado de **Produtores**) — não é uma aba de uma tela "Cadastros". A antiga `web/cadastros.html` (Produtores + Localidades em abas segmentadas) foi dividida em duas views.
- **Topo da view (linha única):** **busca à esquerda** (`Buscar localidade`) + botão **Nova localidade à direita**.
- **Tabela:** `.tbl.cards` com colunas `Localidade` (`.cell-id` + pino `.av.pin`) · `Produtores` (contagem) · ações; no mobile vira cartões.
- **Ação por linha:** botão **Editar** (`.btn.btn-secondary.btn-sm`) abre o modal de localidade — mesmo componente de **Nova localidade**.
- **Modal de localidade (`.modal.modal-lg`):** nome, endereço/referência, **gatilho de mapa em tela cheia** (`.map-trigger` → captura a coordenada, que nunca é exibida — só o estado "definido") e **produtores vinculados** (chips com adicionar/remover via select). É mais rico que o bottom sheet do mobile (que só captura nome + endereço).
- **Busca:** filtra as linhas no cliente (`#locBusca` sobre `#locTbody tr`), com estado vazio `Nenhuma localidade encontrada.`
- **Vínculo produtor↔localidade:** o modal lista os produtores a partir de um espelho da página de Produtores (no protótipo, lista fixa coerente com `web/produtores.html`; na implementação real, vem da mesma fonte de dados).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** o FAB e o sheet respeitam insets inferiores; no iOS, home indicator; no Android, `.plat-android` oculta `.home-indicator`.
- **Bottom sheets:** a criação é um bottom sheet nas duas plataformas; em RN usar `@gorhom/bottom-sheet` ou `Modal` com gesto de arrastar; o `.grab` corresponde à alça.
- **Alvos de toque:** ≥44px (HIG) e ≥48dp (Material) — FAB, "Voltar" (44px) e botão de salvar (64px) atendem; linhas da lista, se tornadas clicáveis, devem ter altura suficiente.
- **Mapa RN:** lista → `FlatList` com `Pressable`/`View`; FAB → `Pressable` flutuante; folha → `Modal`/`@gorhom/bottom-sheet`; campos → `TextInput`; toast → componente com `AccessibilityInfo`. Distinção: no Android o FAB segue Material (elevação/ripple), no iOS botão flutuante simples via `Platform.select`.

## Acessibilidade
- FAB com `aria-label="Nova localidade"`.
- Bottom sheet com `role="dialog"`/`aria-modal`; gerenciar foco ao abrir/fechar.
- Ícone de pino e `.grab` decorativos.
- Toast anunciado por leitor de tela.
- Foco visível por teclado (camada global em `app.css`); linguagem simples (público não-técnico).

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q4** (localidade tem 1..N produtores; não existe rótulo de tanque comunitário/próprio).
- Cadastro de produtor por localidade: [`22-produtor-novo.md`](../22-produtor-novo.md); uso da localidade em rotas: [`25-rota-editar.md`](../25-rota-editar.md).
