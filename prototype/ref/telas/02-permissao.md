# 02 · Permissão de localização

`screens/02-permissao.html` · Papel: **Motorista** · Fluxo: **Acesso** · Plataforma: iOS/Android (status bar adapta via `data-platform="ios"`)

> Pedido único e explicado de consentimento de localização. Mostra por que serve, deixa claro que é só durante a rota, e **não bloqueia** quem disser "Agora não".

---

## Propósito
Solicitar a localização **uma única vez** (F8), com transparência sobre o uso ("só enquanto o app estiver aberto, durante a rota") e benefício para o laticínio. A negação é suave: dá para coletar do mesmo jeito, só sem o mapa do trajeto. A decisão é gravada para não repetir o pedido.

## Navegação (de / para)
- **Chega de:** `01-login.html` (no primeiro acesso, quando `coleta.localizacao` ainda não foi decidido).
- **Vai para:**
  - `03-inicio.html` — em ambos os casos: "Permitir localização" (`permitir()`, grava `permitida`) ou "Agora não" (grava `adiada` e segue). **As duas decisões são persistidas** para que o pedido **não se repita** (F8).

---

## Componentes

### 1. Hero — pedido de localização
- **Propósito:** apresentar o pedido com um ícone-âncora de localização e a promessa de uso limitado.
- **Design system:** `body { background: var(--brand) }`, `.hero` (gradiente sobre `--brand`), `.statusbar.on-brand`, `.badge` (selo translúcido com ícone de pin).
- **Copy/dados:** título `Pode usar a sua localização?`; sub `Só enquanto o app estiver aberto, durante a rota. Serve para o laticínio acompanhar a coleta.`
- **Acessibilidade:** ícone do selo é decorativo; texto branco sobre verde com contraste adequado; frase curta e direta.

### 2. Folha branca — por que pedimos (lista "why")
- **Propósito:** justificar o pedido com benefícios concretos, em linguagem simples.
- **Design system:** `.sheet` (cartão branco, `border-radius: 30px 30px 0 0`, padding com `env(safe-area-inset-bottom)`); `.why > .w` (cada item: `.wi` ícone em `--brand-wash`, `.wt` título, `.ws` descrição em `--muted`).
- **Copy/dados:**
  - `Mostra por onde você passou` — `O laticínio vê o trajeto da rota e a sua última posição.`
  - `Confirma o local de cada coleta` — `Marca onde o leite foi recolhido, sem você precisar digitar nada.`
- **Acessibilidade:** ícones decorativos; cada item com título + explicação; texto pequeno, mas alto contraste.

### 3. Nota — pedido único + negação não bloqueia
- **Propósito:** reduzir o medo de permitir, deixando claro que é uma vez só e que negar não trava o uso.
- **Design system:** `.note` (ícone "i" + texto em `--faint`).
- **Copy:** `Pedimos só uma vez. Se você não permitir, dá para coletar do mesmo jeito — o trajeto fica sem o mapa.`
- **Regra de domínio:** consentimento único e não bloqueante — ver [F8](../04-views-e-fluxos.md).

### 4. Ações — Permitir / Agora não
- **Propósito:** decidir o consentimento.
- **Design system:** `.actions` (empurrado ao fim por `margin-top:auto`); primária `.btn.btn-primary.btn-block.btn-lg` (≥64px); secundária `.later` (texto em `--muted`, `min-height: var(--tap)` 56px).
- **Copy:** `Permitir localização` / `Agora não`.
- **Interação:** `permitir()` grava `localStorage.coleta.localizacao = 'permitida'` e vai a `03-inicio.html`; "Agora não" grava `localStorage.coleta.localizacao = 'adiada'` e vai a `03-inicio.html`. Em ambos os casos `coleta.localizacao` passa a estar **definido**, então os próximos logins **não re-exibem** esta tela (F8: pedido único). ⚠ **Protótipo:** o HTML atual de "Agora não" navega **sem gravar** (`location.href='03-inicio.html'`), fazendo o pedido reaparecer — ajustar para persistir `adiada`.

---

## Estados
- **Padrão:** tela de consentimento com as duas ações.
- **Permitido:** grava `permitida` → próximos logins pulam direto ao Início (ver `01-login.entrar()`).
- **Adiado ("Agora não"):** grava `adiada` e vai ao Início → próximos logins também pulam o pedido (rastreio degrada, sem mapa do trajeto). ⚠ **Protótipo:** ainda não persiste `adiada` (ver Componente 4).
- **Sem variações de erro:** não há diálogo do SO simulado no protótipo (o consentimento real do OS acontece no app nativo).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `.statusbar.on-brand` clara sobre o hero; em RN `StatusBar barStyle="light-content"` + `SafeAreaView`.
- **Áreas seguras:** a sheet já usa `env(safe-area-inset-bottom)`; em RN usar `useSafeAreaInsets()` para o padding inferior. Tela sem tabbar e sem home indicator visível.
- **Permissão nativa:** esta é a tela **pre-prompt** (educa antes de chamar o SO). Em RN, "Permitir" deve disparar o diálogo nativo (`react-native-permissions` / `Geolocation`) — preferir localização **só em uso** (`whenInUse`), coerente com a copy "enquanto o app estiver aberto".
- **Alvos de toque:** primária 64px; "Agora não" 56px (`--tap`) — acima de 44px/48dp.
- **Mapa RN:** lista "why" → `View`/`FlatList`; botões → `Pressable`; persistência → `AsyncStorage` (`coleta.localizacao`); fluxo pós-decisão sempre para a tela de Início.

## Acessibilidade
- Alvos grandes (64px/56px) adequados ao público rural.
- Texto explicativo simples, foco no benefício e no caráter opcional.
- Foco visível (camada global `app.css`); `prefers-reduced-motion` respeitado.
- Negação não punitiva: reforça que dá para coletar mesmo sem permitir.

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F8** (permissão de localização pedida uma vez; negar não bloqueia).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q17** (geo como validação suave, não obrigatória).
