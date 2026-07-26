# Contrato vigente — Coleta

> Supersede [`prototype/ref/arquitetura/contratos/coleta.md`](../../prototype/ref/arquitetura/contratos/coleta.md),
> que fica como registro da intenção de produto. Resource-oriented por
> [ADR-0008](../adr/0008-api-rest-orientada-a-recursos.md).

## O modelo: um run congelado sobre um ledger append-only

São **três tabelas** (`apps/api/src/modules/collection/schema.ts`) e **uma regra de projeção**
(`packages/core/src/collection/projection.ts`). Tudo o mais é leitura.

### `runs` — a saída de um motorista, num dia, numa rota

A **identidade é o UUID** que o cliente cunhou; a tupla `(company, route, date, driver)` é
**descritiva** e **deliberadamente não tem índice único** (C7). Dois motoristas na mesma rota no mesmo
dia é um fato real do campo — um substituto que assume, um colega que ajuda — e é exatamente isso que
produz os conflitos que este domínio reconcilia. Recusar a segunda saída não resolveria nada: apagaria
o leite da segunda.

| Coluna | O que carrega |
| --- | --- |
| `status` | `in_progress` \| `finalized`. Reabrir volta para `in_progress` — **não** existe um terceiro status |
| `finalized_at` | **Mantido na reabertura** (#21): que a rota já esteve fechada é história |
| `reopened_at` | O que faz o painel dizer "reaberta" — nunca um número de versão |
| `delivered_at` | A entrega no laticínio, **opcional e posterior** à finalização (F14); nunca pré-requisito de nada |
| `route_version_id` | Auditoria de QUAL composição foi congelada. O snapshot é a fonte de verdade, não isto |

### `run_snapshot_producers` — o roster congelado no start

O `POST /runs` resolve a composição atual da rota (`resolveRoster`, o mesmo código que serve
`GET /v1/routes/{id}/roster` — os dois não podem divergir) e **copia** produtor, localidade e os dois
**nomes** para dentro do run (§3.6). Nomes copiados, não joinados: renomear um produtor ou recompor uma
rota nunca reescreve um run que já aconteceu.

**Um run lê o próprio snapshot, nunca a composição viva.** Um roster vazio é legítimo — uma rota sem
localidades, ou cujas localidades não têm membro na versão corrente.

### `collection_events` — o ledger

**Append-only: nenhuma linha é jamais atualizada ou apagada.** Uma correção, uma resolução de conflito
e a decisão sobre uma avulsa são **linhas novas** que nomeiam o que substituem em `supersedes_ids`
(`uuid[]`):

| `supersedes_ids` | O que é |
| --- | --- |
| `[]` (vazio) | uma medição original — do motorista, ou uma avulsa |
| 1 id | uma **correção** (admin) ou a decisão sobre uma avulsa (vincular / descartar) |
| N ids | uma **resolução de conflito** — fecha todos os valores correntes do par de uma vez |

Outras colunas que carregam decisão:

- **`run_id` é `NULL` apenas numa resolução de conflito.** O valor digitado pelo laticínio não é
  medição de ninguém, e hospedá-lo num dos runs em disputa seria arbitrário.
- **`producer_id` é `NULL` numa avulsa que ninguém atribuiu ainda** (C6).
- **`collection_date` é denormalizado do run**, para que uma resolução sem run ainda tenha o dia que
  decide.
- **`origin`** (`driver` \| `admin`) é **carimbado pelo servidor** a partir do papel-de-ação do
  comando; nunca vem do payload. `author_id` idem, sempre do token.
- **`late_entry`** marca o evento que chegou depois da finalização (F6).
- **`occurred_at` é o relógio do CLIENTE — só exibição.** Nada de valor depende dele.

## Projeção: "o valor atual é o evento que ninguém substituiu"

A regra vive em **um lugar** — `@coleta/core` — e é dita em SQL só onde uma fila precisaria carregar o
ledger inteiro para saber o que continua aberto (`stillCurrent` em `queries.ts`, `currentValues` no
repositório). As três dizem a mesma coisa.

**`id` é uuidv7 em todo o sistema, então comparar strings É ordenar por tempo.** Nenhum relógio é
consultado na projeção.

- **Dentro de um run, o último vence.** O motorista corrige re-registrando (tela 06), e a eleição é
  `latestPerProducer` — o maior id. Um re-registro **não** preenche `supersedes_ids`.
- **Da medição eleita, segue-se a cadeia para a frente** (`resolveValue`): quem substituiu, e quem
  substituiu aquilo. Quando vários eventos substituem o MESMO evento, vence o de maior id — a mesma
  regra de recência, para que o resultado não dependa da ordem em que as linhas chegaram. O laço é
  limitado pela contagem de eventos, então um ciclo corrompido não trava uma leitura.
- **Entre runs, é conflito — e não se resolve sozinho** (C3). `projectRun` filtra os eventos do próprio
  run antes de eleger: um read query afrouxado que devolvesse linhas de outro run jamais poderia
  auto-resolver um conflito.
- `replaced: true` significa que o valor vencedor veio de FORA do run. Uma correção interna é ela mesma
  o último evento do run, então mostra `replaced: false` — **não** é um selo de "foi corrigido".

### O que é um conflito, exatamente

Um conflito é **duas ou mais PARTES correntes** do par `(produtor, data)`. Uma parte é:

1. **uma por run** — o maior id entre os eventos correntes daquele run, porque dentro de um run o
   motorista corrige re-registrando; e
2. **cada evento sem run, sozinho** — uma resolução de conflito não tem irmãos contra quem se reduzir.

Essa é `currentParts` (`apps/api/src/modules/collection/current-parts.ts`), e a query de conflitos
exprime a MESMA regra como agregado SQL
(`count(distinct run_id) + count(*) filter (where run_id is null) >= 2` — `count(distinct)` ignora
NULLs no Postgres, que é justamente por que os sem-run precisam ser contados à parte). Se as duas
divergirem, a fila esconde um par que o endpoint resolve alegremente.

A consequência de (2) é o ponto: **um par resolvido REABRE** quando um lançamento tardio chega de um
terceiro run — resolução + medição tardia = 2 partes = conflito de novo. É por isso que a resolução
aparece na lista com `driver` e `route_name` nulos, em vez de sumir e deixar `pending_total` contando
algo invisível.

### Partes decidem; valores são fechados

Uma resolução **substitui todos os valores correntes do par, não só as partes representativas.** Um run
pode ter mais de um evento corrente (o `recordEntry` só pergunta o snapshot e a idempotência), e deixar
o mais antigo de pé colocaria aquele run de volta na contagem — o par reabriria sozinho, sem ninguém
tocar em nada. As **partes** decidem se há conflito e o que é escolhível; os **valores** são o que a
decisão fecha.

Pelo mesmo motivo, **uma resolução tem de substituir o evento CORRENTE**, nunca um ancestral já
substituído: `projectRun` começa a travessia no último evento do run, então uma resolução pendurada num
ancestral nunca é alcançada e a decisão do laticínio some em silêncio.

## Superfície HTTP (`/v1/collection`)

`origin` é o papel-de-ação: as escritas de campo são do **motorista**, a reconciliação e **todas as
leituras** são do **admin**. O motorista nunca lê um run por HTTP — é o pull do sync que vai entregá-lo
ao app, exatamente como em Rotas.

```
POST /v1/collection/runs                          → 201/200 run detail   (driver)
POST /v1/collection/runs/{id}/entries             → 201/200 run detail   (driver)
POST /v1/collection/runs/{id}/loose-entries       → 201/200 run detail   (driver)
POST /v1/collection/runs/{id}/finalization        → 200 run detail       (driver ou admin)
POST /v1/collection/runs/{id}/reopening           → 200 run detail       (admin)
PUT  /v1/collection/runs/{id}/delivery            → 200 run detail       (driver ou admin)

POST /v1/collection/entries/{id}/corrections      → 201/200 run detail   (admin)
POST /v1/collection/resolutions                   → 201/200 conflicts    (admin)
POST /v1/collection/loose-entries/{id}/resolution → 201/200 loose queue  (admin)

GET  /v1/collection/conflicts?cursor=&limit=      → { items[], next_cursor, pending_total }
GET  /v1/collection/loose-entries?cursor=&limit=  → { …, pending_total, pending_liters }
GET  /v1/collection/runs?date=&route_id=&status=  → { items[], next_cursor }
GET  /v1/collection/runs/{id}                     → run detail
```

Notas que não se adivinham:

- **Toda escrita ENDEREÇADA a um run responde com o detalhe do run**, para que nenhum cliente precise de
  uma leitura de follow-up. Quem escolhe é o recurso do path, não onde a linha cai: a decisão sobre uma
  avulsa grava um evento COM `run_id`, mas o path endereça `/loose-entries/{id}`, então ela responde a
  fila. As duas resoluções respondem **a fila que acabaram de mudar**.
- **`conflicts` e `loose-entries` são registradas ANTES de `/runs/:id`** — segmento estático antes do
  irmão paramétrico, ou o Fastify casa `conflicts` como um id.
- **Dois ids do mesmo formato, em lugares diferentes de propósito** numa correção: o **path** nomeia o
  evento que está sendo substituído, o **body** nomeia o evento NOVO que o admin está cunhando (o
  uuidv7 dele é a chave de idempotência). Trocar os dois compila — quem prende a direção é
  `apps/api/test/collection-http.test.ts`.
- **Idempotência**: o cliente cunha o uuidv7 e ele **é** o id do recurso. Reenviar responde **200** com
  o estado existente e não escreve nada — nunca 409. Reenviar o MESMO id contra **outro run** não é
  replay: é outra medição usando um id já tomado, e é recusada (`entry belongs to another run`).
  Responder `created: false` ali perderia a medição em silêncio, que é exatamente o retry que a outbox
  offline vai tornar rotina.
- **`pending_total` / `pending_liters` são contadores de badge, não metadados de paginação**: contam a
  fila inteira e ignoram o cursor.
- **O motorista NUNCA é validado contra o motorista da rota.** Assumir a rota de um colega é suportado —
  e é metade da origem dos conflitos.

### Recusas (RFC 9457, `application/problem+json`)

O `code` é estável e switchable pelo cliente; o status sai da tabela única em
`packages/contracts/src/common/problem.ts`.

| `code` | Status | Quando |
| --- | --- | --- |
| `run not found` / `entry not found` | 404 | ausente ou de outro tenant |
| `producer not found` | 404 | vincular avulsa a produtor inexistente **ou inativo** — vincular exige `active` |
| `locality not found` | 404 | avulsa com `locality_id` que o tenant não conhece |
| `producer not in run snapshot` | 409 | medição para quem não está no roster congelado — a resposta de campo é a avulsa (F4) |
| `producer already in run snapshot` | 409 | vincular avulsa a produtor que o run já tem contaria os litros duas vezes |
| `entry already superseded` | 409 | corrigir/decidir sobre um evento que já não é o corrente |
| `entry is not a producer collection` | 409 | corrigir uma avulsa ainda não atribuída |
| `entry is not a run measurement` | 409 | corrigir uma **resolução de conflito** — para mudar a decisão, resolva o par de novo |
| `entry belongs to another run` | 409 | reenviar um `id` de evento já usado contra OUTRO run — o id É o recurso, e pertence a um run só |
| `entry is not a loose collection` | 409 | decidir sobre um evento que tem produtor |
| `no conflict for this producer and date` | 409 | menos de duas partes correntes |
| `source entry is not part of this conflict` | 409 | escolheu um evento que não é parte do par |

## Regras que um implementador erraria

- **`0` litros é uma medição real, `null` é ausência de registro** (F3). "coletado · 0 L" nunca é
  "não visitado": um produtor com 0 conta em `recorded_count`, sua localidade conta como `visited`, e
  **uma correção para `0` É o delete deste sistema** (#22). Nada é apagado.
- **Uma avulsa exige `> 0`** (C6) e **fica fora de todo total até o vínculo**. Descartar é um evento
  superveniente com `liters: 0` e `producer_id NULL` — o registro continua legível e nunca conta.
- **Vincular a um produtor que já está no snapshot do run é RECUSADO** (409). O que o admin quer nesse
  caso é uma correção da linha daquele produtor, não um vínculo.
- **Vincular exige o produtor ATIVO**, ao contrário de `recordEntry`, que só pergunta o snapshot
  congelado: quem estava no snapshot foi visitado e o leite existe — desativar no catálogo não desfaz o
  tanque. Vincular é um ato novo de arquivamento.
- **"Criar e vincular" são DUAS chamadas do cliente** (cria o produtor no catálogo, depois vincula).
  Nenhum endpoint cria produtor como efeito colateral de uma coleta. As duas metades falham diferente,
  e o retry da segunda não pode recriar a primeira (`createThenLink` em `LooseEntriesQueue.tsx`).
- **Finalizar é hard só para o app.** Um lançamento do motorista contra um run finalizado é **aceito
  com `late_entry: true`**, não recusado (F6): o servidor não distingue um app que ignorou a
  finalização de um evento capturado antes dela que só chegou agora. `late_entry` fica na linha e
  **não** aparece no read model — o que o admin vê é o valor mudando.
- **Reabrir mantém `finalized_at`** (#21) e apenas volta o status; não existe status "reaberta", existe
  `reopened_at`.
- **Numa resolução em que uma medição vence, os litros são lidos da LINHA, nunca do payload**: o
  cliente escolhe QUAL valor, jamais QUAL valor é.
- **Uma resolução pertence a nenhum run**, então uma correção sobre ela é recusada **antes** de
  escrever. Se fosse recusada depois, a escrita comitaria e a camada HTTP — sem run para responder —
  reportaria `entry not found`: uma escrita bem-sucedida reportada como recurso ausente.
- **O snapshot não tem coluna de posição**, então a ordem da tela 10 É a da leitura do snapshot
  (`locality_name, producer_name`), e a das avulsas do run é a de `eventsTouching` (`order by id`, que
  em uuidv7 é ordem de captura, porque a projeção preserva a ordem que recebe). As filas de pendências
  são keyset desc — `(collection_date, producer_id)` nos conflitos, `(collection_date, id)` nas
  avulsas —, dia mais recente primeiro. Uma leitura sem `order by` remontaria a tela em ordem diferente
  a cada carregamento.

## Telas (admin web)

Quatro rotas, todas admin-only, todas alimentadas por `sdk.collection.*`:

| Rota | Tela |
| --- | --- |
| `/collection` | o dia — filtro por data, uma linha por run, total e status |
| `/collection/runs/:id` | o detalhe — localidades, produtores, correção, finalizar/reabrir, avulsas do run |
| `/pendencias/conflitos` | a fila de conflitos, agrupada por dia pelo CLIENTE (a API manda plano) |
| `/pendencias/avulsas` | a fila de avulsas — vincular, criar-e-vincular, descartar |

Todo comando invalida o ramo `['collection']` inteiro: o ledger é **uma** projeção vista de quatro
ângulos, e uma correção muda um run E pode esvaziar um conflito.

## Pendências conhecidas

- **O app do motorista e o envelope de sync são a PRÓXIMA fatia.** Nada aqui é offline-capable: esta
  fatia existe para acertar o contrato REST de comandos que a outbox vai batelar. `apps/mobile` não
  toca em Coleta.
- **Qualidade (domínio 7) e Rastreamento (domínio 8) são fatias separadas.** `runs.route_version_id` é
  gravado, mas a **config de qualidade deliberadamente NÃO entra no snapshot** — ao contrário do que o
  contrato de protótipo previa. O painel (tela 13) depende de Rastreamento e ficaria meio cego hoje.
- **As filas de conflitos e de avulsas IGNORAM `next_cursor`.** Uma fila maior que uma página (20 por
  padrão) anuncia um `pending_total` maior que os blocos que renderiza, e o resto fica inalcançável.
  Consistente com as demais telas — a API pagina, a UI vai alcançar numa passada única.
- **O `<select>` de produtor na fila de avulsas renderiza uma única página paginada**
  (`useProducers({ active: true })`), então num laticínio com muitos produtores os últimos não são
  oferecidos.
- **Corrigir o evento MAIS ANTIGO de um run é permitido** e faz daquela correção a resposta do run,
  deslocando a medição posterior (a correção tem id maior, e `latestPerProducer` elege por id). Se
  deveria ser recusado é uma questão de produto em aberto. A UI não oferece o caminho — ela só expõe o
  `entry_id` corrente —, mas a API aceita.
- **`PUT /runs/{id}/delivery` não tem UI.** O SDK e o hook (`useSetDelivery`) existem e são testados,
  mas nenhuma tela dispara; a entrega é só exibida ("Entregue" / "Entrega pendente").
- **O que o contrato de protótipo previa e NÃO foi construído:** `geo` com `accuracy_m` e soft-flag de
  distância, `new_producer` embutido no vínculo, filtros `from`/`to` nas filas,
  `collection/driver-history` (tela 11) e `collection/pending-counts`. As avulsas guardam `lat`/`lng`
  e `locality_id` opcionais, sem nenhuma regra de proximidade.
- **Smoke end-to-end:** `apps/api/scripts/smoke-collection.sh` percorre a história inteira com `curl`
  contra um stack real e afere os números em cada passo. Ele escreve no banco para o qual a API aponta —
  é para stack de desenvolvimento.
