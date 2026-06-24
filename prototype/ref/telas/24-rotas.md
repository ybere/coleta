# 24 · Rotas

`screens/24-rotas.html` · Papel: **Admin** · Fluxo: **Gestão (cadastros)** · Plataforma: iOS/Android (RN)

> Lista os modelos de rota (uma por dia da semana) com motorista, contagem de localidades/produtores e selo de qualidade quando a rota tem exame ligado. FAB para criar uma nova rota.

---

## Propósito
Mostrar os **modelos de rota** cadastrados — cada rota é associada a um dia da semana, um motorista e um conjunto de localidades. O selo "Qualidade" aparece nas rotas com exame de qualidade configurado. Cada cartão abre o editor da rota; o FAB cria uma nova.

## Navegação (de / para)
- **Chega de:** `13-painel.html` (painel do admin) — botão "Voltar" retorna a ele.
- **Vai para:**
  - `13-painel.html` — botão "Voltar" (app bar).
  - `25-rota-editar.html` — cada cartão de rota (`.rcard`) e o FAB "Nova rota".

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a seção e permitir recuar.
- **Design system:** `.appbar`, `.ab-back` (44px), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Cadastros` · título `Rotas`.
- **Acessibilidade:** `.ab-back` com `aria-label="Voltar"`; foco visível (camada global `app.css`).
- **Interação/navegação:** voltar → `13-painel.html`.

### 2. Rótulo de contagem
- **Propósito:** mostrar quantas rotas ativas existem.
- **Design system:** `.section-label`.
- **Copy/dados (exemplo):** `4 rotas ativas`.

### 3. Cartões de rota (lista de modelos)
- **Propósito:** apresentar cada modelo de rota com seus metadados e abrir o editor.
- **Design system:** `.rcard` (link `<a>`, estilo local: surface, borda, `--r`, `--shadow-1`, `:active` → `--surface-2`) > `.rt-top` (`.rt-day` mono uppercase em `--brand` + `.chip.ok` opcional com `.dot`), `h3` (display), `.rt-meta` (spans com `<b>` para valores).
- **Copy/dados (exemplo):**
  - `Terça-feira` · chip `Qualidade` · **Rota Terça · Sul** · Motorista **Antônio** · **5** localidades · **14** produtores
  - `Segunda-feira` (sem chip) · **Rota Segunda · Norte** · Motorista **Carla** · **6** localidades · **16** produtores
  - `Quinta-feira` · chip `Qualidade` · **Rota Quinta · Oeste** · Motorista **Antônio** · **5** localidades · **13** produtores
  - `Sexta-feira` (sem chip) · **Rota Sexta · Leste** · Motorista **Carla** · **4** localidades · **12** produtores
- **Acessibilidade:** cartão inteiro é um link (alvo amplo); o chip `Qualidade` deve ser texto legível, não só cor; `.rt-day` em maiúsculas via CSS (manter texto original para leitores de tela).
- **Interação/navegação:** cada `.rcard` → `25-rota-editar.html`.
- **Regra de domínio:** uma rota por dia da semana — ver [§3.5](../03-refinamentos.md); o selo Qualidade reflete a config do exame por rota — ver [Q7](../02-arquitetura-e-dominio.md).

### 4. Chip Qualidade
- **Propósito:** sinalizar que a rota tem exame de qualidade ligado.
- **Design system:** `.chip.ok` (com `.dot`), altura inline 24px.
- **Copy/dados (exemplo):** `Qualidade`.
- **Acessibilidade:** não confiar só na cor verde; texto "Qualidade" já presente.
- **Interação/navegação:** indicador, não clicável isolado (faz parte do cartão-link).

### 5. FAB — Nova rota
- **Propósito:** criar uma nova rota.
- **Design system:** `.fab` (link `<a>`, ícone "+" SVG 26px).
- **Copy/dados (exemplo):** `aria-label="Nova rota"`.
- **Acessibilidade:** `aria-label` presente; alvo cobre 44px/48dp.
- **Interação/navegação:** → `25-rota-editar.html` (mesma tela do editor, em modo de criação).

---

## Estados
- **Padrão:** 4 cartões de rota; duas com chip `Qualidade`, duas sem.
- **Com qualidade × sem qualidade:** o chip `.chip.ok` aparece só nas rotas com exame configurado.
- **`:active`:** cartão escurece (`--surface-2`) ao toque.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** FAB respeita inset inferior; no Android `.plat-android` oculta `.home-indicator`.
- **Bottom sheets:** não há nesta tela.
- **Alvos de toque:** ≥44px (HIG) e ≥48dp (Material) — cartões (altura ampla), FAB e "Voltar" (44px) atendem.
- **Mapa RN:** lista de cartões → `FlatList` com `Pressable`; FAB → `Pressable` flutuante (Material com elevação no Android via `Platform.select`); chip → `View`+`Text`; números em `.num`/tabular → `Text` com `fontVariant: ['tabular-nums']`.

## Acessibilidade
- Cartões como links com alvo grande; FAB com `aria-label="Nova rota"`.
- Chip Qualidade comunicado por texto, não só cor.
- Dia da semana legível mesmo com `text-transform` (texto original preservado).
- Foco visível por teclado (camada global em `app.css`); linguagem simples (público não-técnico).

## Regra de domínio relacionada
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.5** (rotas por dia da semana, associação e reconciliação).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q7** (qualidade opcional por rota, refletida no chip).
- Edição/criação: [`25-rota-editar.md`](../25-rota-editar.md).
