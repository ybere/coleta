# 08 · Escolher produtor (fora da rota)

`screens/08-buscar-produtor.html` · Papel: **Motorista** · Fluxo: **Coleta** · Plataforma: iOS/Android (status bar adapta via `data-platform`)

> Busca de produtor que será coletado agora mesmo que **não esteja na rota de hoje**. Lista todos, filtra por nome/localidade (sem acento), mostra estado vazio e oferece o atalho para registrar uma **coleta avulsa** quando o produtor não está na lista.

---

## Propósito
Permitir registrar uma coleta fora da rota planejada, localizando rapidamente o produtor por busca tolerante a acentos. Quando não há resultado — ou o produtor não existe no sistema — encaminha para a **coleta avulsa**, que segue para a revisão do laticínio.

## Navegação (de / para)
- **Chega de:** `04-rota.html` (botão "Voltar" aponta para a rota).
- **Vai para:**
  - `06-coleta.html` — ao tocar em qualquer produtor da lista (todas as linhas têm `href="06-coleta.html"`).
  - `09-avulsa-motorista.html` — atalho "Registrar coleta avulsa".
  - `04-rota.html` — botão "Voltar" (app bar).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar o contexto "fora da rota".
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Fora da rota` · título `Escolher produtor`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`.
- **Interação:** voltar → `04-rota.html`.

### 2. Texto introdutório
- **Propósito:** explicar para que serve a tela.
- **Design system:** `.intro` (custom local, `--muted`).
- **Copy:** `Busque o produtor que você vai coletar agora, mesmo que ele não esteja na rota de hoje.`

### 3. Campo de busca
- **Propósito:** filtrar produtores em tempo real.
- **Design system:** `.bigsearch` (custom local, 58px, ícone de lupa + input), `:focus-within` com anel `--brand-wash`.
- **Copy/dados (exemplo):** placeholder `Digite o nome do produtor` · `autocomplete="off"`.
- **Interação:** `input` → `render(q.value)`; busca com `semAcento()` (normaliza NFD, remove diacríticos, minúsculas) sobre nome **e** localidade.
- **Acessibilidade:** input 58px (alvo grande); placeholder em `--faint`.

### 4. Rótulo de contagem
- **Propósito:** indicar o total ou quantos foram encontrados.
- **Design system:** `.section-label` (`#countLabel`).
- **Copy/dados (exemplo):** sem filtro → `Todos os produtores`; com filtro → `N produtor(es) encontrado(s)` (singular/plural dinâmico).

### 5. Lista de produtores
- **Propósito:** acesso direto ao produtor para iniciar a coleta.
- **Design system:** `.row` (link), `.r-lead` (iniciais como avatar de texto), `.r-main` (`.r-title`/`.r-sub`), `.r-trail` (chevron). Renderizada por JS via `render()`.
- **Copy/dados (exemplo):** 8 produtores no protótipo — ex.: `Maria das Graças` / `Sítio Boa Vista`, `José Pereira` / `Comunidade Pé de Serra`, `Tereza Andrade` / `Bairro Rural Ipê`, `João Mendes` / `Sítio Três Lagoas`. Iniciais por `iniciais(nome)` (1ª+2ª palavra).
- **Interação:** cada linha → `06-coleta.html`.
- **Acessibilidade:** linhas são `<a>` (alvo grande); chevron decorativo.

### 6. Estado vazio
- **Propósito:** comunicar busca sem resultado e oferecer saída.
- **Design system:** `.empty` (`#empty`, custom local: `.ei` ícone de lupa, `.et` título, `.es` subtítulo), exibido quando `itens.length === 0`.
- **Copy:** `Nenhum produtor encontrado` · `Confira o nome ou registre uma coleta avulsa.`

### 7. Atalho — registrar coleta avulsa
- **Propósito:** caminho quando o produtor não está cadastrado.
- **Design system:** `.newprod` (link tracejado ≥64px, `.np-ic` ícone de leite, `.np-t` título, `.np-s` sub).
- **Copy:** `Não está na lista? Registrar coleta avulsa` · `O laticínio confere e liga ao produtor depois`.
- **Interação:** → `09-avulsa-motorista.html`.
- **Regra de domínio:** coleta avulsa → revisão — ver [F4](../04-views-e-fluxos.md).

### 8. Toast (infra)
- **Design system:** `.toast` (`#toast`) presente; não acionado nesta tela.

---

## Estados
- **Padrão:** "Todos os produtores" + lista completa; estado vazio oculto.
- **Filtrando:** rótulo muda para contagem; lista filtra por nome/localidade sem acento.
- **Sem resultado:** lista vazia + bloco "Nenhum produtor encontrado"; atalho de avulsa sempre visível.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** conteúdo em `.body`; sem ação fixa de rodapé. No Android, sem home indicator.
- **Alvos de toque:** busca 58px, linhas de produtor e atalho de avulsa ≥64px — cobrem ≥44px (iOS) e ≥48dp (Android).
- **Mapa RN:** lista → `FlatList` (filtro no estado, não regenerando HTML); busca → `TextInput`; linhas → `Pressable`; normalização sem acento → `String.prototype.normalize('NFD')`; navegação por `navigation.navigate`. Diferenças finas via `Platform.select`.

## Acessibilidade
- Busca tolerante a acentos (reduz erro de digitação em campo).
- Alvos grandes; linhas e atalho como elementos acionáveis (`<a>`/`Pressable`).
- Contagem em texto (não só visual) para confirmar o resultado da busca.
- Foco visível e `prefers-reduced-motion` (camada global `app.css`).

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F4** (coleta avulsa → revisão do laticínio).
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C6** (avulsa não conta no total até a revisão).
