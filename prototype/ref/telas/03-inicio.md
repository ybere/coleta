# 03 · Início

`screens/03-inicio.html` · Papel: **Motorista** · Fluxo: **Coleta** · Plataforma: iOS/Android (status bar adapta via `data-platform="ios"`)

> Tela inicial do dia: cartão da rota de hoje com botão de iniciar, troca de empresa (quem coleta para mais de uma), resumo de ontem e estado das coletas salvas. Também aciona bloqueio por rota em aberto, card de entrega pendente e cobertura da rota de um colega.

---

## Propósito
Ser o **centro de comando do motorista**: mostra a rota do dia e permite iniciar a coleta; troca entre empresas (multi-tenant); resume o dia anterior; sinaliza pendências (rota não finalizada bloqueia o início; entrega no laticínio pendente) e oferece a ação rara de **cobrir a rota de um colega** (C1).

## Navegação (de / para)
- **Chega de:** `01-login.html` / `02-permissao.html` (após entrar), `16-convite.html` (aceitar convite), retorno após `10-finalizar.html`. Aba "Início" da tabbar.
- **Vai para:**
  - `04-rota.html` — botão "Iniciar coleta de hoje" (`.start-btn`) e ao assumir a rota de um colega (`assumir()`).
  - `10-finalizar.html` — botão "Finalizar rota em aberto" (banner de pendência).
  - `17-avisos.html` — ação "Avisos" na app bar.
  - `14-conta.html` — avatar "Conta" na app bar.
  - `12-sync.html` — link "Ver" em "Coletas salvas".
  - **Tabbar:** `03-inicio.html` (ativa), `04-rota.html`, `11-historico.html`, `13-painel.html`.

---

## Componentes

### 1. App bar — saudação + ações
- **Propósito:** contextualizar o dia e dar acesso a avisos e conta.
- **Design system:** `.appbar.greet` (h1 27px), `.ab-kicker` (data), `.ab-action` (ampliado para 52px no CSS local; com badge de aviso e avatar "AS").
- **Copy/dados (exemplo):** kicker `Terça-feira · 16 jun`; título `Bom dia, Antônio`.
- **Acessibilidade:** `aria-label="Avisos"` e `aria-label="Conta"`; ações 52px (acima de 44px/48dp); ponto de notificação sobre o sino.
- **Interação:** Avisos → `17-avisos.html`; Conta → `14-conta.html`.

### 2. Banner de bloqueio — rota anterior em aberto
- **Propósito:** impedir iniciar uma nova rota com a anterior não finalizada (finalização hard).
- **Design system:** `.pend-banner` (tokens `--warn-wash`/âmbar), `.pb-ic` (alerta), `.pb-t`/`.pb-s`, botão `.btn.btn-primary.btn-block`.
- **Copy:** `Você tem uma rota em aberto` · `A rota de ontem (Segunda · Norte) não foi finalizada. Finalize e envie antes de iniciar a de hoje.` · botão `Finalizar rota em aberto`.
- **Interação:** controlado por `localStorage.coleta.rotaPendente !== 'resolvida'` → mostra o banner, **desabilita** `.start-btn` (`disabled` + `aria-disabled`); tocar no botão de iniciar (bloqueado) faz o banner piscar (realce âmbar). Botão do banner → `10-finalizar.html`.
- **Regra de domínio:** rota em aberto bloqueia o início — ver [F19](../02-arquitetura-e-dominio.md) (fim do dia hard) e [§3.1](../03-refinamentos.md).

### 3. Card de entrega no laticínio (opcional, pós-finalização)
- **Propósito:** lembrar de confirmar a entrega do leite quando há entrega pendente.
- **Design system:** `.deliver-card` (tokens `--brand-wash`/`--brand-ink`), `.dc-ic` (caminhão), `.dc-t`/`.dc-s`, botão `.btn.btn-primary.btn-block`, `.dc-later` (48px).
- **Copy:** `Já entregou o leite no laticínio?` · `A rota de hoje foi finalizada. Confirme a entrega quando chegar — é opcional.` · `Confirmar entrega` / `Agora não`.
- **Interação:** aparece quando `localStorage.coleta.entrega === 'pendente'`. `confirmarEntrega()` grava `entregue`, esconde o card e mostra toast `Entrega confirmada · obrigado!`; `adiarEntrega()` apenas esconde o card (segue pendente).
- **Regra de domínio:** entrega opcional pós-finalização — ver [F14](../04-views-e-fluxos.md). Ponte com [`10-finalizar.md`](10-finalizar.md) (overlay grava `coleta.entrega`).

### 4. Troca de empresa (multi-tenant)
- **Propósito:** alternar a empresa exibida quando o motorista coleta para mais de uma.
- **Design system:** `.emp-switch` (linha clicável com `.es-av` avatar/sigla colorida, `.es-k`/`.es-n`, `.es-go` com `.es-count` e ícone de troca); `aria-haspopup="dialog"`.
- **Copy/dados (exemplo):** rótulo `Empresa`; nome `Laticínio Boa Serra`; hint `Tocar para trocar`.
- **Interação:** `abrirEmpresas()` abre a bottom sheet "Suas empresas". **Auto-oculta** quando há só 1 empresa (`EMPRESAS.length < 2`). Empresa ativa persistida em `localStorage.coleta.empresaAtiva`.

### 5. Cartão da rota de hoje (hero)
- **Propósito:** apresentar a rota do dia e o botão-âncora de iniciar.
- **Design system:** `.hero-route` (gradiente verde, `--r-lg`), `.hr-label`, h2 em `--display`, `.hr-meta` (produtores/localidades), `.hr-chips > .hchip` (Qualidade/Localização ligada), `.hr-status`, botão `.btn.btn-block.btn-lg.start-btn` (branco sobre verde).
- **Copy/dados (exemplo):** `Rota de hoje` · `Rota Terça · Sul` · `14 produtores` · `5 localidades` · chips `Qualidade ligada` / `Localização ligada` · status `Rota pronta no celular · atualizada agora há pouco` · botão `Iniciar coleta de hoje`.
- **Interação:** botão → `04-rota.html` (exceto quando desabilitado pelo bloqueio). Conteúdo trocado por `aplicar(i)` conforme a empresa ativa; o chip "Qualidade ligada" some quando `qual=false`.
- **Regra de domínio:** iniciar rota — ver [F1](../04-views-e-fluxos.md).

### 6. Resumo de ontem (dois cards)
- **Propósito:** dar contexto do desempenho anterior.
- **Design system:** `.section-label`, `.twocol` > `.stat` (e `.stat.milk` dourado para litros, usando `--milk-deep`), `.s-val.num`, `.s-lab`.
- **Copy/dados (exemplo):** `Resumo de ontem · Laticínio Boa Serra`; `1.240 L` `Coletado ontem`; `14 de 14` `Produtores visitados`.
- **Acessibilidade:** números em `--display` + `.num` (tabular); dourado só no total coletado (token de domínio).

### 7. Coletas salvas (status de sincronização)
- **Propósito:** tranquilizar que os dados estão salvos/enviados.
- **Design system:** `.section-label`, `.card.sync-row` (`.sr-ic` em `--ok-wash`, `.sr-t`/`.sr-s`, `.sr-see` "Ver").
- **Copy/dados (exemplo):** `Tudo salvo e enviado` · `Enviado há 2 minutos · nada pendente` · `Ver`.
- **Interação:** "Ver" → `12-sync.html`.

### 8. Cobrir a rota de um colega (ação rara)
- **Propósito:** assumir a rota de outro motorista (C1), exigindo sinal.
- **Design system:** `.cover-link` (discreto, em `--muted`), com nota `.faint.center` abaixo.
- **Copy:** `Cobrir a rota de um colega` · nota `Para cobrir a rota de um colega é preciso estar com sinal.`
- **Interação:** `abrirCobrir()` abre a sheet com rotas disponíveis; `assumir(nome)` fecha, mostra toast `Baixando <rota>…` e vai a `04-rota.html`.
- **Regra de domínio:** assumir rota de colega — ver [C1](../05-revisao-de-consistencia.md).

### 9. Bottom sheet — Suas empresas
- **Propósito:** escolher a empresa ativa.
- **Design system:** `.bsheet-scrim`/`.bsheet` (`role="dialog"` `aria-modal`), `.grab`, h3 `Suas empresas`, `.bs-lead`, `.bs-list` com `.emp-opt` (`.eo-av`, `.eo-n`/`.eo-s`, `.eo-ck` check). A ativa recebe `.active`.
- **Copy:** `Suas empresas` · `Você coleta para mais de uma empresa. Escolha qual quer ver agora.`
- **Interação:** `trocarEmpresa(i)` aplica, re-renderiza, fecha e (se trocou) mostra toast `Mostrando <empresa>`; grava `coleta.empresaAtiva`.

### 10. Bottom sheet — Cobrir rota de colega
- **Propósito:** listar rotas de colegas para assumir.
- **Design system:** `.bsheet`, `.bs-list` > `.emp-opt` (avatar de iniciais coloridas, nome da rota + colega/contagem, chevron), `.bs-hint` (confirmação de sinal).
- **Copy/dados (exemplo):** `Rota Quarta · Centro` · `Marcos Teles · 11 produtores`; `Rota Quinta · Oeste` · `Carla Nunes · 13 produtores`; hint `Você está com sinal agora — dá para baixar.`
- **Interação:** `assumir(nome)` → toast + `04-rota.html`.

### 11. Tabbar + home indicator
- **Design system:** `.tabbar` com 4 `.tab` (Início ativa, Rota, Histórico, Painel); `.home-indicator` (iOS).
- **Plataforma:** `js/chrome.js` esconde a aba **Painel** quando `localStorage.coleta.papel==='motorista'` (o seletor casa o `href` `13-painel.html`); `.plat-android` oculta o home indicator e ajusta a tabbar.

---

## Estados
- **Padrão (motorista, 1 empresa):** seletor de empresa oculto; hero com a rota do dia; botão de iniciar ativo.
- **Multi-empresa:** `.emp-switch` visível; troca via sheet, com toast e persistência.
- **Rota em aberto (bloqueio):** banner âmbar + `.start-btn` desabilitado; iniciar pisca o banner.
- **Entrega pendente:** `.deliver-card` visível até confirmar ou adiar.
- **Sem pendências:** banners ocultos; "Tudo salvo e enviado".
- **Qualidade desligada (por empresa):** chip "Qualidade ligada" some.
- **Cobrir colega:** sheet com rotas; toast "Baixando…" antes de navegar.

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `.statusbar` padrão (fundo claro) desenhada por `js/chrome.js` via `data-platform`/`?p=android`; em RN `StatusBar barStyle="dark-content"` + `SafeAreaView`.
- **Áreas seguras:** `.home-indicator` (iOS) ocultado por `.plat-android`; em RN usar `useSafeAreaInsets()` e ajustar a tabbar por plataforma.
- **Bottom sheets:** "Suas empresas" e "Cobrir rota" → `Modal` + `@gorhom/bottom-sheet` (ou Action Sheet nativo); scrim com toque para fechar.
- **Alvos de toque:** ações da app bar 52px; botões de iniciar/banner 56–64px; "Agora não"/`.sr-see` ≥48px — cobrem 44px(HIG)/48dp(Material).
- **Mapa RN:** listas de empresas/rotas → `FlatList`; cards/hero → `View`; botões → `Pressable`; toast → componente próprio ou lib; estado por papel/empresa/pendências → `AsyncStorage` (`coleta.papel`, `coleta.empresaAtiva`, `coleta.rotaPendente`, `coleta.entrega`, `coleta.localizacao`) no lugar de `localStorage`; ocultar aba Painel via lógica de papel.

## Acessibilidade
- Alvos grandes (52–64px) adequados ao público rural; ações com `aria-label`.
- Sheets como diálogos (`role="dialog"`, `aria-modal`, `aria-labelledby`).
- Bloqueio comunicado por banner + botão desabilitado com `aria-disabled` (e realce visual ao tentar).
- Toasts informativos; foco visível (camada global `app.css`); linguagem simples.

## Regra de domínio relacionada
- [`ref/04-views-e-fluxos.md`](../04-views-e-fluxos.md) — **F1** (iniciar rota), **F14** (entrega no laticínio opcional).
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8/Q9** (multi-tenant e papéis), **Q19** (fim do dia hard → bloqueio de rota em aberto).
- [`ref/03-refinamentos.md`](../03-refinamentos.md) — **§3.1** (finalização hard).
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C1** (assumir/cobrir rota de colega).
- Telas ligadas: [`10-finalizar.md`](10-finalizar.md) (origem das pendências de finalização/entrega), `04-rota.html` (destino do início).
