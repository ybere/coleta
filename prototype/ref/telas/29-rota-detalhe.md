# 29 · Detalhe da rota (finalizada)

`screens/29-rota-detalhe.html` · Papel: **Admin** · Fluxo: **Gestão (rota finalizada)** · Plataforma: iOS/Android (RN)

> Detalhe de uma rota já finalizada. O laticínio (admin) pode corrigir o valor de um produtor mesmo com a rota fechada — a correção fica registrada com origem "laticínio", pode ser 0, e substitui o valor do motorista; produtores não registrados podem ser lançados.

---

## Propósito
Mostrar a prestação de contas de uma rota **finalizada** e permitir a **correção pós-finalização pelo laticínio**: ajustar o valor de cada produtor (inclusive lançar quem ficou "não registrado"). A correção é editada numa folha (bottom sheet) com um campo numérico grande, **pode ser 0** (registra que não houve produção), o **motorista não é notificado**, fica no histórico da rota com **origem: laticínio**, e **recalcula o total** ao salvar. Estado documentado conforme o arquivo atual (ver observação).

## Navegação (de / para)
- **Chega de:** `13-painel.html` (alvo da seta "Voltar").
- **Vai para:**
  - `13-painel.html` — seta "Voltar" da app bar.
  - Não há navegação de saída pela correção: salvar/cancelar apenas fecha a folha e atualiza a tela in-place (toast).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a rota fechada e voltar ao painel.
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy/dados (exemplo):** kicker `Rota Norte · finalizada · 16 jun` · título `Detalhe da rota`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`; foco visível (global).
- **Interação/navegação:** voltar → `13-painel.html`.

### 2. Cabeçalho da rota (total + meta)
- **Propósito:** dar o total da rota e a identificação do motorista.
- **Design system:** bloco local `.rota-hd` com `.tot.num` (`#tot`, display 34px, `--milk-deep`, tabular) e `.meta`.
- **Copy/dados (exemplo):** total `1.420 L` · meta `Carla Nunes · motorista` / `16 produtores`.
- **Acessibilidade:** total em tabular-nums; dourado-leite reservado a totais.
- **Interação/navegação:** atualizado por `recalc()` ao salvar uma correção (base ilustrativa dos demais produtores + soma dos listados).

### 3. Aviso de correção do laticínio (contexto)
- **Propósito:** explicar que correção é possível mesmo com a rota fechada e o que ela significa.
- **Design system:** bloco local `.ctx` (fundo `--brand-wash`), `.ci` (ícone lápis), `.ct`/`.cs`.
- **Copy/dados (exemplo):** título `Correção do laticínio` · texto `Você pode ajustar um valor mesmo com a rota fechada. A correção fica registrada (origem: laticínio) e substitui o valor do motorista.`
- **Regra de domínio:** correção pós-finalização é do laticínio, origem registrada — ver [§3.1](../03-refinamentos.md) e [C3](../05-revisao-de-consistencia.md).

### 4. Lista de produtores (rows)
- **Propósito:** prestação de contas por produtor com ação de corrigir/lançar.
- **Design system:** `.section-label` (`Produtores`) + `.row.prow` (`data-prod`/`data-val`, `data-naoreg="1"` no não registrado), `.r-lead` (iniciais), `.r-main` (`.r-title`/`.r-sub`), `.r-trail` com `.r-amount.num` (`<b class="v">`) e botão local `.r-edit` (`Corrigir`/`Lançar`). Após correção: `.prow.corr` + chip local `.corr-chip` (`Corrigido pelo laticínio`).
- **Copy/dados (exemplo):**
  - `Maria das Graças · Sítio Boa Vista` · `96 L` · botão `Corrigir`.
  - `José Pereira · Comunidade Pé de Serra` · `88 L` · botão `Corrigir`.
  - `Pedro Lima · Recanto do Vale · não registrado` · `—` · botão `Lançar` (`data-val="0"`, `data-naoreg="1"`).
  - `Tereza Andrade · Bairro Rural Ipê` · `74 L` · botão `Corrigir`.
- **Acessibilidade:** iniciais decorativas; valor em tabular-nums; não registrado mostra `—` em `--faint`.
- **Interação/navegação:** `abrir(this)` abre a folha de correção com nome e valor pré-preenchidos (campo vazio quando não registrado).

### 5. Folha de correção (bottom sheet editor)
- **Propósito:** editar/lançar o valor em litros do produtor.
- **Design system:** `.bsheet-scrim` (`#scrim`) + `.bsheet.editor` (`#sheet`, `role="dialog"` `aria-modal="true"` `aria-labelledby="edTitle"`), `.grab`, `h3` (`#edTitle`), `.bs-lead` (`#edSub`), bloco local `.big-num` (`input#edVal` `inputmode="numeric"` `aria-label="Litros"` + `.un` `L`), `.bs-hint`, `.bs-actions` com `.btn.btn-primary.btn-block.btn-lg` (Salvar) e `.btn.btn-secondary.btn-block` (Cancelar).
- **Copy/dados (exemplo):** título `Corrigir — <Nome>` ou `Lançar valor — <Nome>` · lead `Informe o valor correto em litros. Isso substitui o registro do motorista.` · hint `Pode ser 0 — registra que não houve produção. O motorista não é notificado; fica no histórico da rota.` · ações `Salvar correção` / `Cancelar`.
- **Acessibilidade:** diálogo modal com rótulo; campo numérico grande com `aria-label`; foco no campo após ~250 ms; botões grandes.
- **Interação/navegação:** `salvar()` normaliza o número (não-dígitos viram 0), atualiza valor/`.v`, remove `data-naoreg`, troca o botão para `Corrigir`, marca `.prow.corr`, insere o chip `Corrigido pelo laticínio`, chama `recalc()`, fecha e mostra toast `Correção salva · <Nome>`. `Cancelar`/scrim fecham sem salvar.

### 6. Toast
- **Design system:** `.toast` (`#toast`).
- **Copy/dados (exemplo):** `Correção salva · <Nome>`.

---

## Estados
- **Padrão:** lista de produtores com valores; não registrado mostra `—` e botão `Lançar`.
- **Editando:** folha aberta com valor pré-preenchido (vazio se não registrado).
- **Corrigido:** linha com `.corr` + chip `Corrigido pelo laticínio`; valor atualizado; total recalculado; pode ser **0** (registra ausência de produção).
- **Não registrado lançado:** ao salvar, o `—` vira número e o botão passa de `Lançar` para `Corrigir`.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `js/chrome.js` a partir de `data-platform="ios"`/`?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** a folha (`.bsheet`) ancora ao rodapé respeitando `env(safe-area-inset-bottom)`; Android sem home indicator (`.plat-android`).
- **Bottom sheet:** em RN, `Modal` + lib de sheet (ex.: `@gorhom/bottom-sheet`); o `.bsheet-scrim` vira backdrop com toque-para-fechar.
- **Alvos de toque:** ≥44px / ≥48dp — botões `Corrigir`/`Lançar`, `Salvar correção` (64px) e `Cancelar`.
- **Mapa RN:** total/labels → `Text`; lista de produtores → `FlatList`; valores `data-*` viram props/estado; folha → `Modal`+sheet; campo numérico → `TextInput` (`keyboardType="numeric"`); recálculo e marcação "corrigido" no estado do componente; toast → `Snackbar`/componente; diferenças finas via `Platform.select`.

## Acessibilidade
- Diálogo modal rotulado (`aria-labelledby`/`aria-modal`); campo com `aria-label="Litros"`; foco automático no campo.
- Botão "Voltar" 44px; ação primária ≥64px; "Cancelar" alvo amplo.
- Texto explícito de que 0 é válido e que o motorista não é notificado.
- Foco visível por teclado (global em `app.css`); `prefers-reduced-motion` respeitado.

## Regra de domínio relacionada
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.1** correção pós-finalização é do laticínio (origem registrada); **§3.3** reabertura/correção com rota fechada.
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C3** correção × conflito (correção do laticínio substitui o valor do motorista; pode ser 0).
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F3** (não registrado × 0: lançar quem não tinha registro).

> **Observação (estado atual real):** No HTML atual a app bar mostra a rota como **"Rota Norte"** no kicker (`Rota Norte · finalizada · 16 jun`), enquanto o `recalc()` usa a base **1.420 L** e há 4 produtores listados de um total de **16**; a função `recalc()` mantém os demais produtores como base ilustrativa fixa (`1420 - (96+88+0+74)`). Documentado conforme o código presente.
>
> **Inconsistência ilustrativa de nome de rota:** esta tela rotula a rota de 1.420 L como **"Rota Norte"**, mas em `17-avisos.html` a mesma coleta de 1.420 L aparece como **"Rota Segunda · Norte"** (`Coleta enviada · Rota Segunda · Norte — 1.420 L`). É divergência de dados de protótipo entre telas, não uma regra; sinalizada para alinhamento futuro.
