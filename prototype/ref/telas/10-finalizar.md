# 10 · Finalizar coleta

`screens/10-finalizar.html` · Papel: **Motorista** · Fluxo: **Fim do dia** · Plataforma: iOS/Android (status bar adapta via `data-platform`)

> Tela de fechamento do dia. Mostra o total coletado, avisa pendências, exige uma confirmação obrigatória e — depois de finalizar — oferece a confirmação **opcional** de entrega do leite no laticínio.

---

## Propósito
Encerrar a coleta do dia de forma **inequívoca e irreversível para o motorista** (finalização *hard*): consolida o total, sinaliza localidades não visitadas, e dispara o envio dos dados ao laticínio. Após o fechamento, abre o passo opcional de **entrega no laticínio**.

## Navegação (de / para)
- **Chega de:** `04-rota.html` (botão "Finalizar coleta do dia") · `03-inicio.html` (banner "rota em aberto").
- **Vai para:**
  - `04-rota.html` — botão "Voltar" (app bar) e "Voltar à rota" (folha de confirmação).
  - `03-inicio.html` — após confirmar a finalização e escolher uma opção de entrega.

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a etapa e permitir recuar sem finalizar.
- **Design system:** `.appbar`, `.ab-back`, `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy:** kicker `Fim do dia` · título `Finalizar coleta`.
- **Acessibilidade:** `.ab-back` 44px, `aria-label="Voltar"`; foco visível (camada global `app.css`).
- **Interação:** voltar → `04-rota.html`.

### 2. Total do dia (hero)
- **Propósito:** dar o número-âncora da rota em destaque.
- **Design system:** `.total-hero`, `.tv` (display 66px, `--milk-deep`, `num`/tabular), `.tl`, `.tsub`.
- **Copy/dados (exemplo):** rótulo `Total coletado na Rota Terça · Sul` · valor `996 L` · sub `9 de 14 produtores · 3 de 5 localidades`.
- **Acessibilidade:** número grande com `font-variant-numeric: tabular-nums`; contraste do dourado-leite ≥ 3:1 (texto grande).

### 3. Aviso de localidades não visitadas
- **Propósito:** sinalizar que a rota será fechada incompleta (sem zerar nada sozinho).
- **Design system:** `.warn-card`, `.wc-ic`, `.wc-t`, `.wc-s` (tokens `--warn`/`--warn-wash`).
- **Copy:** `2 localidades não foram visitadas` + explicação de que a decisão acontece ao finalizar.
- **Regra de domínio:** distinção pendente × 0 — ver [F3](../04-views-e-fluxos.md).

### 4. Resumo por localidade (lista)
- **Propósito:** prestação de contas por parada antes de fechar.
- **Design system:** `.brk .row`, `.r-lead`/`.r-lead.done`, `.r-main` (`.r-title`/`.r-sub`), `.r-trail .r-amount`, `.chip.warn`.
- **Dados (exemplo):** visitadas → Sítio Boa Vista 312 L, Pé de Serra 386 L, Santa Clara 298 L; não visitadas → Recanto do Vale, Bairro Rural Ipê (chip `Não visitada`).

### 5. Confirmação obrigatória (checkbox)
- **Propósito:** trava de segurança — só habilita o fechamento após o aceite consciente.
- **Design system:** `.confirm`, `input[type=checkbox]` (26px, `accent-color: --brand`), `.ct`.
- **Copy:** `Confirmo que terminei a coleta de hoje. Depois de finalizar, eu não consigo adicionar novas coletas — só o laticínio pode corrigir.`
- **Interação:** ao marcar → habilita o botão `#fin` (`disabled` removido).
- **Regra de domínio:** confirmação obrigatória ao finalizar, finalização *hard* — ver [F5](../04-views-e-fluxos.md) e [§3.1](../03-refinamentos.md).

### 6. Ação primária — Finalizar e enviar
- **Design system:** `.btn.btn-primary.btn-block.btn-lg` (≥64px), `.btn-primary:disabled`, `.lock-note`.
- **Copy:** botão `Finalizar e enviar` · nota `Os dados são enviados ao laticínio quando houver sinal.`
- **Interação:** abre a folha de confirmação (se há localidades não visitadas).

### 7. Folha de confirmação — finalizar sem localidades
- **Propósito:** guarda ativa contra fechar a rota incompleta por engano.
- **Design system:** `.bsheet-scrim`, `.bsheet`, `.bs-ic`, `.bs-list`/`.bs-item`, `.bs-actions`.
- **Copy:** título `Finalizar sem 2 localidades?` · ações `Voltar à rota` (segura) / `Finalizar mesmo assim` (cautela).
- **Interação:** "Voltar à rota" → `04-rota.html`; "Finalizar mesmo assim" → `confirmarFinal()`.

### 8. Overlay de sucesso + entrega no laticínio (opcional)
- **Propósito:** confirmar o fechamento e oferecer o passo **opcional** de entrega.
- **Design system:** `.done-ov`, `.ring`, `.ov-deliver`, `.ov-yes` (branco s/ verde), `.ov-later`.
- **Copy:** `Coleta finalizada!` · `996 L registrados · serão enviados ao laticínio quando houver sinal.` · pergunta `Você já entregou o leite no laticínio?` · ações `Sim, já entreguei` / `Confirmar depois`.
- **Interação:** grava `localStorage.coleta.entrega = entregue | pendente` e vai para `03-inicio.html` (que mostra o card "entrega pendente" quando aplicável).
- **Regra de domínio:** entrega opcional pós-finalização — ver [F14](../04-views-e-fluxos.md).

---

## Estados
- **Padrão:** botão *Finalizar* **desabilitado** até marcar a confirmação.
- **Pendência:** aviso + chips `Não visitada` quando há localidades sem visita; folha de guarda no fechamento.
- **Sucesso:** overlay verde com o total.
- **Entrega:** pergunta → `entregue` (sem pendência) ou `pendente` (card no Início + chip no Histórico).
- **Sem pendências (variação):** sem aviso nem folha — finalização direta após o aceite.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** desenhada por `js/chrome.js` a partir de `data-platform` (ou `?p=android`) — iOS (Dynamic Island/notch, ordem sinal→wi-fi→bateria) × Android (punch-hole, wi-fi→sinal→bateria). Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** rodapé usa `env(safe-area-inset-bottom)` (home indicator do iOS); no Android, insets do sistema e **sem** home indicator (`.plat-android` oculta).
- **Folha + overlay:** bottom sheet nas duas plataformas; em RN, `Modal` + lib de sheet (ex.: `@gorhom/bottom-sheet`) ou `ActionSheetIOS`/equivalente Material.
- **Alvos de toque:** ≥44px (HIG iOS) e ≥48dp (Material Android) — a ação primária (64px) e o checkbox cobrem ambos.
- **Mapa RN:** total/labels → `Text`; resumo por localidade → `FlatList`/`View`; botões → `Pressable`; gravação do estado de entrega → `AsyncStorage` (substitui o `localStorage` do protótipo); diferenças finas via `Platform.select`.

## Acessibilidade
- Alvos de toque grandes: ação primária ≥64px; "Voltar" 44px; "Confirmar depois" ≥48px.
- Checkbox 26px com `accent-color` da marca; rótulo clicável (`label[for]`).
- Foco visível por teclado (camada global em `app.css`); `prefers-reduced-motion` respeitado nos overlays.
- Linguagem simples e direta (público não-técnico).

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F3** (não registrado × 0), **F5** (confirmação obrigatória, admin também finaliza), **F14** (entrega no laticínio, opcional).
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.1** finalização *hard*; correção pós-finalização é do laticínio.
