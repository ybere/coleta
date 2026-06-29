# Contrato — Composições de leitura (BFF / agregadores)

> Leituras que **cruzam domínios** ou **compõem uma tela inteira numa chamada**. Aqui **não** se redefinem as consultas dos domínios — elas são **referenciadas pelos nomes canônicos** ([`coleta.md`](./coleta.md), [`rotas.md`](./rotas.md), [`rastreamento.md`](./rastreamento.md), [`notificacoes.md`](./notificacoes.md)); cada composição diz **o que agrega** e **por que vive aqui**. Fundamentos em [`../dominios.md`](../dominios.md); convenções e marcadores no [`00-indice.md`](./00-indice.md).
>
> Convenções (do índice): `company`/papéis vêm do **token**; consultas: `GET /v1/<domain>/<action>` (online) ou pull unificado (motorista). Marcadores: 🔁 multi-componente · 🌐 web-only · 📴 offline (motorista) · 📤 mídia · ⚠ a reconciliar.

---

## Princípio — quando agregar, quando separar

- **Prefira AGREGADORES** quando **uma tela mostra vários componentes coerentes do mesmo conjunto de dados**: 1 chamada → **coerência garantida** (os widgets, a tabela e o popup leem do mesmíssimo recorte; impossível mostrarem números divergentes).
- **Mantenha SEPARADO** o que é **carregado sob demanda** (percurso/mapa por heartbeat) ou tem **granularidade fina diferente** (roster, changelog detalhado). Juntar isso só engorda a query-mãe e quebra o cache.
- **Reconsultar após escrita:** toda composição é leitura; após qualquer comando que a afete (finalizar/reabrir/confirmar entrega/vincular/resolver), **reconsultar** — invalidação de leitura pós-escrita (princípio 4–5 do índice).
- Estas composições **não introduzem novas projeções de domínio**: são **fan-in** das projeções já contratadas. Se um campo não existe num domínio, ele se contrata **lá**, não aqui.

---

## Consultas (leitura)

### `dashboard/daily` · GET /v1/dashboard/daily · 🔁 (tela 13 — **query-mãe**)

A **única** consulta da home da Central. Serve **simultaneamente**, do **mesmo conjunto de rotas-do-dia**:

- **widgets de resumo** — Leite, Produtores, Pendências;
- **subtítulo dinâmico** (ex.: "N rotas em andamento · M finalizadas");
- **tabela "Rotas hoje"**;
- **popup de mapa** (multi-motorista), quando pedido.

Tudo derivado do **MESMO recorte** garante coerência (o widget "Leite" bate com a soma da tabela). **Cruza domínios:** Coleta (litros, produtores, status de run, entrega) + Rastreamento (última posição) + Reconciliação (contadores de pendências).

- **Parâmetros:** `data` (default = hoje), `rota?`, `motorista?`, `status?`, `incluir_posicao?: bool` (🌐 **web** — quando `true`, anexa `ultima_posicao` em cada item p/ o popup de mapa). **Fonte única da última posição do Painel** (o endpoint standalone `tracking/last-position` foi removido); o **polling** do Painel reusa esta consulta com `incluir_posicao=true`. O bloco `ultima_posicao` carrega `{ lat, lng, atualizado_em, min_desde_heartbeat }` (vindo de Rastreamento).
- **Ordenação / paginação da tabela "Rotas hoje":** ordena por **status** (`andamento` primeiro; depois `finalizada`/`reaberta`) e, dentro de cada grupo, por **nome** (`rota_nome`). **Sem paginação** — o dia cabe sempre numa página (volume diário baixo). Se um dia crescer a ponto de não caber, migra para **cursor keyset** (convenção 6 do índice).
- **DTO — item por rota** (referencia *Painel — Rotas hoje* de [`coleta.md`](./coleta.md) + *última posição* de [`rastreamento.md`](./rastreamento.md)):
  ```
  {
    rota_id, rota_nome,
    motorista { id, nome, iniciais, cor },
    status: "andamento" | "finalizada" | "reaberta",
    progresso { feitos, total },
    litros_coletados,
    ritmo { media_entre_paradas, no_horario: bool, atraso_min_por_parada },
    atualizado {
      tipo: "heartbeat" | "ultima_parada",
      min_desde_heartbeat,            // quando tipo = heartbeat
      horario_ultima_parada           // quando tipo = ultima_parada
    },
    entrega { status: "entregue" | "pendente" | "nenhum" },
    ultima_posicao? { lat, lng, atualizado_em, min_desde_heartbeat }  // só quando incluir_posicao = true (🌐) — vindo de Rastreamento
  }
  ```
- **DTO — agregados** (do mesmo recorte; o widget é só uma redução da lista):
  ```
  {
    resumo_leite       { coletado, entregue, estimado },
    resumo_produtores  { coletados, estimados, zerados },
    pendencias         { conflitos, avulsas },          // ver collection/pending-counts
    contagem_por_status{ total, andamento, finalizada, reaberta }
  }
  ```
  - **Denominador estável (total da run):** `progresso.total` (DTO do item) e `resumo_produtores` contam **TODOS os produtores do roster** do snapshot — denominador fixo, não muda com filtro. Os filtros de exibição (`rota?`/`motorista?`) afetam **apenas a lista exibida**, nunca o denominador: o "X de Y" continua sempre sobre o roster real.
- **Web-only / fora da query-mãe:**
  - o **popup de mapa multi-motorista** depende de `incluir_posicao` (🌐) — última posição é best-effort de Rastreamento;
  - o **percurso por rota** (`tracking/route-trail`) é **carregado sob demanda** ao abrir o detalhe de um motorista no mapa — **NÃO** faz parte desta query-mãe (granularidade e custo diferentes).
- **Pós-escrita:** após `collection/finalize` / `collection/reopen` / `collection/confirm-delivery` (e resoluções de Reconciliação), **reconsultar** — a query-mãe é a fonte única que mantém todos os componentes coerentes.

---

### `routes/detail` · GET /v1/routes/detail · (tela 29 — agregador)

BFF que **compõe numa carga** o que a tela de detalhe da rota precisa para abrir, sem o cliente orquestrar várias chamadas. Cruza **Coleta + Rotas**.

- **Parâmetros:** `rota_id`, `data?` (default = **coleta mais recente** dessa rota).
- **DTO — blocos** (cada bloco **aponta** para sua consulta-fonte; **não** duplicar campos aqui):
  ```
  {
    instancia:  → collection/run-detail    // produtores, valor atual, total, status do run
                  (ver "Detalhe da rota / coleta" em coleta.md)
    modelo:     → routes/model             // localidades, motorista, qualidade do modelo
                  (ver rotas.md)
    changelog:  → routes/changelog         // 🌐 "o que mudou nesta rota"
                  (ver rotas.md)
    banner_instancia: { ... }              // estado da run (andamento/finalizada/reaberta,
                                           //  reaberta-por, lançado-após-finalização)
  }
  ```
- **Fora do agregador (de propósito):**
  - `routes/roster` fica **SEPARADO** — é usado **ao iniciar a run** e para **coletas futuras** (resolve o roster vigente), não para descrever uma run já existente (que tem snapshot próprio).
  - **Percurso/mapa** (Rastreamento) permanece **separado e web-only** — vive na tela 13 (`dashboard/daily` + `tracking/route-trail`), não na 29.
- **Pós-escrita:** após `collection/correct-value` / `collection/link-loose` / `collection/finalize` / `collection/reopen`, **reconsultar** o bloco `instancia` (o `modelo`/`changelog` mudam só por comandos de Rotas).

---

### `collection/driver-history` · GET /v1/collection/driver-history · 📴 (tela 11)

**Hero de agregados + lista diária numa única leitura.** Cruza **apenas Coleta**, mas é **leitura composta de uma tela** — por isso aparece aqui.

- **Parâmetros:** `motorista?` (default = autor do token), `periodo?` (default = semana corrente).
- **DTO canônico em [`coleta.md`](./coleta.md)** (*"Histórico do motorista"*) — **aqui só se referencia** (não duplicar DTO).
- **Por que aparece aqui:** é **leitura composta de uma tela** (hero de agregados + lista diária numa única leitura). Cruza **apenas Coleta**, mas o motivo de figurar entre as composições é o **fan-in / leitura-de-tela** — a projeção em si vive no domínio.

---

### `collection/pending-counts` · GET /v1/collection/pending-counts · 🔁 (telas 26/27 abas · sidebar `.ni-badge` · widget "Pendências" do painel)

**UMA query de contadores servindo 4 lugares.** No protótipo esses números estavam **hard-coded** e divergiam; centralizar evita números diferentes na mesma sessão.

- **Parâmetros:** (nenhum além do contexto de token; opcional `data?` se o painel quiser pendências do dia).
- **DTO canônico em [`coleta.md`](./coleta.md)** (*"Contar pendências"*) — **aqui só se referencia** (não duplicar DTO).
- **Por que aparece aqui:** é **fan-in** — **UMA query de contadores servindo 4 lugares** (no protótipo esses números estavam **hard-coded** e divergiam; centralizar evita números diferentes na mesma sessão).
- **Consumidores:**
  - abas de Reconciliação (telas **26** conflitos / **27** avulsas);
  - badge da sidebar (`.ni-badge`);
  - widget **"Pendências"** do painel — exposto também dentro de `dashboard/daily`.pendencias (mesma fonte; ver acima);
  - feed de **Notificações** ([`notificacoes.md`](./notificacoes.md)) referencia este mesmo contador (não recalcula).
- **Pós-escrita:** após `collection/resolve-conflict` / `collection/link-loose` / `collection/discard-loose`, **reconsultar** (os contadores atualizam juntos).

---

## Pendências / a grilar ⚠

- **Tempo-real vs polling do painel:** ✅ resolvido — **polling no MVP** (`dashboard/daily` em pull periódico; última posição best-effort), tempo-real (WebSocket/SSE) como **fase futura**. Decisão tomada em Rastreamento; ver [`rastreamento.md`](./rastreamento.md).
- **Ordenação / paginação do painel:** ✅ resolvido — ordena por **status** (`andamento` primeiro; depois `finalizada`/`reaberta`) e por **nome** dentro de cada grupo; **sem paginação** (o dia cabe numa página — volume diário baixo); se um dia crescer muito, cai no **cursor keyset** (convenção 6). Especificado na consulta `dashboard/daily`.
- **Total da run:** ✅ resolvido — `progresso.total` e `resumo_produtores` contam **TODOS os produtores do roster** do snapshot (denominador estável); filtros `rota?`/`motorista?` afetam **só a lista exibida**, não o denominador ("X de Y" sempre sobre o roster real). Especificado no DTO de `dashboard/daily`.
- **Onde fixar `collection/driver-history` e `collection/pending-counts`:** ✅ resolvido — **canônico no domínio** ([`coleta.md`](./coleta.md)); `composicoes.md` apenas **referencia** (sem duplicar DTO), mantendo aqui só o POR QUE (leitura-de-tela / fan-in).
