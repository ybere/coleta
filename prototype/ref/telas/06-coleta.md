# 06 · Registrar coleta

`screens/06-coleta.html` · Papel: **Motorista** · Fluxo: **Coleta** · Plataforma: iOS/Android (status bar adapta via `data-platform`)

> Teclado numérico grande para registrar quantos litros foram coletados de um produtor — litros inteiros, podendo ser 0 — com confirmação por GPS e overlay de sucesso. O valor é imutável: para corrigir, registra-se de novo.

---

## Propósito
Capturar a quantidade coletada de um produtor de forma rápida e à prova de erro em campo, com dígitos enormes e teclado dedicado. Reforça as regras de domínio: **litros inteiros**, **pode ser 0** e **valor gravado na hora / imutável** — qualquer correção é um novo registro, não uma edição. Mostra o **GPS** como prova de presença na localidade.

> **Domínio — desfecho único:** o único desfecho é "coletado", com quantidade que pode ser 0 (não há "recusado"/"sem produção" e não se captura motivo do zero — ver [Q5/Q6](../02-arquitetura-e-dominio.md)). Registrar 0 L é diferente de **não registrar** (F3), mas ambos os casos exibem sempre **"Coletado"** — nunca "sem produção".

## Navegação (de / para)
- **Chega de:** `05-localidade.html` (lista de produtores da parada) · `08-buscar-produtor.html` (busca fora da rota — cada produtor da lista aponta para `06-coleta.html`).
- **Vai para:**
  - `05-localidade.html` — botão "Voltar" (app bar) e, automaticamente, ~1,4 s após o overlay de sucesso (`setTimeout(...location.href='05-localidade.html', 1400)`).

---

## Componentes

### 1. App bar — voltar + kicker
- **Propósito:** identificar a etapa e permitir recuar sem registrar.
- **Design system:** `.appbar` (com `padding-bottom:6px` inline), `.ab-back`, `.ab-titles`, `.ab-kicker`. Sem `<h1>` — só o kicker.
- **Copy/dados (exemplo):** kicker `Registrar coleta`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`; foco visível (camada global `app.css`).
- **Interação/navegação:** voltar → `05-localidade.html`.

### 2. Cabeçalho do produtor (quem)
- **Propósito:** confirmar de quem é a coleta antes de digitar.
- **Design system:** `.who` (custom local), `.av` (avatar 48px arredondado, `--brand-wash`/`--brand`), `.nm` (display 21px), `.sb` (subtítulo `--muted`).
- **Copy/dados (exemplo):** iniciais `JP` · nome `José Pereira` · sub `Comunidade Pé de Serra`.
- **Acessibilidade:** nome em peso forte, contraste alto; avatar é decorativo (texto duplicado ao lado).

### 3. Selo de GPS
- **Propósito:** sinalizar que a presença na localidade está confirmada por geolocalização.
- **Design system:** `.geo` (custom local, ícone de pino + texto verde `oklch(45% 0.12 150)`).
- **Copy:** `Local confirmado pelo GPS`.
- **Regra de domínio:** geo da coleta — ver [Q17](../02-arquitetura-e-dominio.md).

### 4. Display do número (litros)
- **Propósito:** dar feedback gigante e legível do valor sendo digitado.
- **Design system:** `.num-display`, `.big` (display 96px, `tabular-nums`), `.big.zero` (cor `--faint` quando 0), `.unit` (`L`, 22px), `.num-hint`.
- **Copy/dados (exemplo):** valor `0` (estado inicial, classe `zero`) · unidade `L` · hint `Quantos litros foram coletados?`.
- **Interação:** `render()` aplica `toLocaleString('pt-BR')` (separador de milhar pt-BR) e alterna a classe `zero` conforme `val===0`.
- **Acessibilidade:** dígitos com `font-variant-numeric: tabular-nums`; tamanho gigante facilita leitura em campo.

### 5. Teclado numérico (pad)
- **Propósito:** entrada de litros com alvos grandes, sem depender do teclado do sistema.
- **Design system:** `.pad` (grid 3 colunas, gap 10px), `.pad button` (62px, `--surface`/`--border`/`--shadow-1`, display 28px), `.pad button.util` (variante secundária `--surface-2`, 18px) para `limpar` e o botão de apagar.
- **Copy/dados:** dígitos `1`–`9`, `0`; utilitários `limpar` e botão de apagar (ícone de backspace).
- **Interação:**
  - `press(d)` — concatena dígito; limite de **4 dígitos** (`String(val).length>=4` bloqueia), evita zero à esquerda.
  - `clearVal()` — zera.
  - `backspace()` — remove o último dígito.
- **Acessibilidade:** botão de apagar com `aria-label="Apagar"`; alvos 62px (acima de 44px/48dp). Litros inteiros garantidos (sem tecla de vírgula).
- **Regra de domínio:** litros inteiros, pode ser 0 — ver [Q5](../02-arquitetura-e-dominio.md).

### 6. Ação primária — Confirmar coleta
- **Propósito:** gravar o valor digitado.
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px).
- **Copy:** `Confirmar coleta`.
- **Interação:** `confirmColeta()` → `finish()` (mostra overlay com o valor atual e navega de volta).

### 7. Atalho "Registrar 0 litros"
- **Propósito:** registrar explicitamente uma coleta de 0 L — distinção entre **0 deliberado** e ausência de registro.
- **Design system:** `.nores` (link-botão centralizado, custom local), `.nores u` (sublinhado em `--brand`).
- **Copy:** `Registrar 0 litros`.
- **Interação:** `registrarZero()` → zera (`val=0`), renderiza e `finish()` (registra 0 L).
- **Regra de domínio:** registrar 0 é diferente de não visitado, mas continua sendo "coletado" — ver [F3](../04-views-e-fluxos.md) e [Q5](../02-arquitetura-e-dominio.md). ⚠ **Protótipo:** o HTML usa a copy "Não houve produção hoje (0 L)" e a função `semProducao()`; ajustar para "Registrar 0 litros".

### 8. Nota de imutabilidade
- **Propósito:** comunicar que o valor é definitivo.
- **Design system:** `.immut` (custom local, ícone de cadeado + texto `--faint`).
- **Copy:** `O valor é gravado na hora. Para corrigir, registre de novo.`
- **Regra de domínio:** valor imutável → novo registro — ver [Q5](../02-arquitetura-e-dominio.md).

### 9. Overlay de sucesso
- **Propósito:** confirmar visualmente o registro antes de retornar.
- **Design system:** `.done-ov` (custom local, fundo `oklch(98% 0.01 150 / .96)` + blur, `.show` para exibir), `.ring` (círculo `--brand` com check, animação `pop`), `h2`, `.amt.num` (valor 40px `--milk-deep`), `p`.
- **Copy/dados (exemplo):** `Coleta registrada!` · valor `0 L` (atualizado para o valor real via `doneAmt`) · `José Pereira · agora`.
- **Interação:** exibido por `finish()`; após **1400 ms** redireciona para `05-localidade.html`.
- **Acessibilidade:** animações respeitam `prefers-reduced-motion` (camada global).

---

## Estados
- **Inicial (zero):** display `0` em `--faint` (classe `zero`); botão sempre habilitado.
- **Digitando:** dígitos acumulam até 4 caracteres; `limpar`/apagar editam.
- **Confirmado:** overlay de sucesso com o valor + nome + "agora", depois volta à localidade.
- **Zero registrado (0 L):** mesmo overlay, valor `0 L` (registro deliberado de "coletado · 0 L").
- **GPS:** selo fixo "Local confirmado pelo GPS" (protótipo não simula falha de GPS).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform="ios"` (ou `?p=android`). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** `.actions` usa `calc(16px + env(safe-area-inset-bottom))` (home indicator iOS); no Android, insets do sistema e **sem** home indicator (`.plat-android` oculta `.home-indicator` — aqui não há indicador no markup).
- **Alvos de toque:** teclas 62px, ação primária 64px, "Voltar" 44px — cobrem HIG iOS (≥44px) e Material Android (≥48dp).
- **Mapa RN:** teclado numérico → `View`/`Pressable` em grid (não usar `Keyboard` do sistema — pad próprio); display → `Text` com `tabular-nums`; overlay de sucesso → `Modal` (ou view absoluta animada); navegação de volta com timer → `setTimeout` + `navigation.goBack()`/`navigate`. Formatação pt-BR via `Intl.NumberFormat`/`toLocaleString`. GPS real via `expo-location`/`react-native-geolocation` (no protótipo é estático). Diferenças finas via `Platform.select`.

## Acessibilidade
- Alvos grandes: teclas 62px, ação primária ≥64px, "Voltar" 44px, botão de apagar com `aria-label`.
- Display gigante com `tabular-nums` — legível para usuário em movimento/luz forte.
- Linguagem simples ("Quantos litros foram coletados?", "Registrar 0 litros").
- Foco visível por teclado e `prefers-reduced-motion` respeitado (camada global `app.css`).

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q5** (litros inteiros, pode ser 0, valor imutável), **Q17** (geo da coleta).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F3** (não registrado × 0 deliberado), **F7** (fluxo de registro de coleta).
