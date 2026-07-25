# Fatia 2 — Rotas (`routes`)

- **Data:** 2026-07-16
- **Status:** aprovado (design), pendente de plano de implementação
- **Domínio:** `routes` (modelos de rota + origem do snapshot da Coleta)
- **Contrato de origem:**
  [`prototype/ref/arquitetura/contratos/rotas.md`](../../../prototype/ref/arquitetura/contratos/rotas.md)
- **Telas de origem:** 24 (lista), 25 (editor), 29 (detalhe — só os blocos de modelo)

---

## 1. Por que esta fatia, e por que agora

O produto tem Catálogo (localidades + produtores, com versionamento de composição) e Auth/Acesso
completos. **Rotas é o elo que falta na cadeia de valor**: Catálogo → Rotas → Coleta. A consulta
`routes/roster` que esta fatia entrega é o que a Coleta congela como snapshot ao iniciar uma run —
nada de Coleta, Sync ou app do motorista pode começar antes dela.

O padrão difícil já existe: o versionamento de composição (#26) foi implementado no Catálogo e sua
lógica pura extraída para `packages/core`. Rotas repete o padrão com outra composição (rota → conjunto
de localidades) e liga um seam que ficou esperando: `hasRoutesReferencing()` em
`apps/api/src/modules/catalog/service.ts` (hoje um stub `return false` com TODO).

**Critério de sucesso da fatia, em uma linha:** o admin cria e edita modelos de rota na web, e
`GET /v1/routes/roster?route_id=…&date=…` responde a lista de produtores que a Coleta vai snapshotar.

### Escopo

| Dentro | Fora |
| --- | --- |
| `routes` — 4 comandos + 5 consultas | `routes/detail` (agregador BFF — cruza Coleta, tela 29 bloco `instance`) |
| `route_versions` append-only + changelog derivado | Qualquer comando/status de execução (finalizar/reabrir = Coleta) |
| Config de qualidade (3 testes, evidência) | `media_id` / vídeo instrutivo (fatia de Mídia traz campo + UI) |
| Guard real de arquivamento no Catálogo | Domínio Qualidade (form/submissão — fatia própria) |
| Admin Web: telas 24, 25 e 29 (cartões de modelo + changelog) | App do motorista (consome rotas via pull do Sync, fatia futura) |
| SDK: `sdk.routes.*` | Painel (tela 13) — composição própria |

### Decisões desta fatia (grill com o usuário, 2026-07-16)

1. **`weekday` não tem unicidade.** É atributo descritivo do modelo (enum `monday…saturday`); sua
   semântica é definir **quais rotas são as default do motorista naquele dia**. Várias rotas podem
   cair no mesmo dia, inclusive do mesmo motorista (§3.5: associação frouxa, sem motor de agenda).
2. **`media_id` fica fora por completo.** `tests[]` = `type` + `enabled` + `evidence`, e o editor não
   mostra seletor de vídeo. A fatia de Mídia adiciona campo (contrato + migração) e UI.
3. **Changelog estruturado, sem copy no servidor.** O contrato pedia `text` humano; a API retorna
   `{ type: add|remove|init, locality_name?, date }` e a web monta a frase ("Recanto do Vale foi
   adicionada à rota"). Mesmo conteúdo, copy e idioma ficam no cliente, como em todo o projeto.
4. **`roster` aceita `date` mas resolve a composição vigente.** Resolução histórica nunca é
   necessária: run já iniciada lê o próprio snapshot (contrato da Coleta). O parâmetro existe pela
   assinatura do contrato e fica documentado como descritivo.

---

## 2. Contratos (`packages/contracts/src/routes/`)

Enums compartilhados: `weekday` = `monday | tuesday | wednesday | thursday | friday | saturday`;
`qualityTestType` = `temperature | alizarol | ph`; `qualityEvidence` = `none | photo | video`.

### Comandos (`commands.ts`)

| Comando | `id` é | Payload | Efeito |
| --- | --- | --- | --- |
| `routes/create` | o `route_id` | `name`, `weekday`, `driver_id`, `substitute_driver_id?`, `locality_ids[]`, `quality.tests[]` | cria o modelo; primeira versão implícita (`reason: init`) |
| `routes/describe` | o `route_id` | `name?`, `weekday?`, `driver_id?`, `substitute_driver_id?` | atualiza atributos, **não versiona** |
| `routes/compose-localities` | event id | `route_id`, `locality_ids[]` (**conjunto-alvo**) | backend diffa contra a vigente; **versiona** se o conjunto mudou; alvo igual = accepted sem versão |
| `routes/configure-quality` | event id | `route_id`, `tests[] { type, enabled, evidence }` | upsert da config, **não versiona** |

Padrões da casa (iguais ao catálogo): idempotência pelo `id` do write (reenvio = `duplicate`),
`company`/autor do token (nunca no payload), resultado `accepted | duplicate | rejected(reason)`.

Em `describe`, `substitute_driver_id` distingue **ausente** (não mexe) de **`null` explícito**
(remove o substituto) — os demais campos opcionais seguem o patch por campos enviados
(`definedOnly`, como no catálogo).

### Consultas (`queries.ts`)

| Consulta | Params | DTO |
| --- | --- | --- |
| `routes/list` | `weekday?`, `driver_id?`, `cursor?`, `limit?` | `{ items[] { route_id, name, weekday, driver { id, name }, localities_count, producers_count, quality_active }, next_cursor?, active_total }` |
| `routes/editor` | `route_id?` | `{ route? { name, weekday, driver_id, substitute_driver_id?, locality_ids[], quality }, weekday_options[], available_drivers[] { id, name }, localities[] { id, name, producers_count } }` |
| `routes/model` | `route_id` | `{ name, weekday, driver { id, name }, substitute_driver? { id, name }, localities[] { id, name, producers_count }, quality { active, tests[] } }` |
| `routes/changelog` | `route_id`, `cursor?`, `limit?` | `{ items[] { type: add \| remove \| init, locality_name?, date }, next_cursor? }` |
| `routes/roster` | `route_id`, `date` | `{ producers[] { producer_id, name, locality_id, locality_name, active } }` |

Notas fechadas no contrato: `active_total` é contador de UI (badge "X rotas ativas" = total de
modelos da company), não metadado de paginação; `routes/list` **não** carrega status de execução;
`editor` e `model` ficam separados (hidratar formulário × projeção read-only); cursor keyset
(convenção 6) em `list` (por `name, id`) e `changelog` (por `version_no` desc). `routes/editor` sem
`route_id` serve a tela de **criação** (só o universo de opções). Item do changelog: um por
localidade afetada — um `compose-localities` que adiciona 2 e remove 1 gera 3 itens com a mesma data.

## 3. Lógica pura (`packages/core/src/routes/composition.ts`)

Espelho do módulo do catálogo, sem I/O:

- `genesisComposition(localityIds)` → intent da versão inicial (`reason: init`).
- `applyComposeLocalities({ current: string[], target: string[] })` →
  `{ added: string[], removed: string[], localityIds: string[] } | null` — `null` quando o alvo é
  igual ao vigente (**não versiona**). A ordem do conjunto resultante é estável (mantém a ordem
  vigente, novos ao final) para diffs legíveis.
- `diffVersions(previous: string[] | null, current: string[])` → itens `add`/`remove`/`init` — usada
  pelo changelog derivado na leitura.

## 4. Schema e módulo da API (`apps/api/src/modules/routes/`)

### Tabelas (Drizzle, `schema.ts` do módulo)

- `routes` — `id` (uuid PK, do cliente), `company_id`, `name`, `weekday` (pgEnum), `driver_id`
  (FK → `users.id`), `substitute_driver_id` (FK nullable), `current_version_id` (FK circular →
  `route_versions.id`, nullable transiente — mesmo desenho de `localities`), timestamps; índice por
  `company_id`.
- `route_versions` — `id`, `route_id` (FK), `version_no`, `locality_ids uuid[]`, `reason`
  (pgEnum `init | compose`), `created_at`; **unique `(route_id, version_no)`** (mesma defesa de race
  do catálogo); índice por `route_id`.
- `route_quality_tests` — `route_id` (FK), `type` (pgEnum), `enabled`, `evidence` (pgEnum);
  **unique `(route_id, type)`**; `configure-quality` faz upsert do conjunto recebido.

### Service (`service.ts`) — validações hard-reject

- `create`/`compose-localities`: toda `locality_id` deve existir, estar **ativa** e ser da company →
  `rejected('unknown or inactive locality')`.
- `create`/`describe`: `driver_id` (e `substitute_driver_id`, se enviado) deve ter membership
  **ativa** com papel `driver` na company → `rejected('driver not found')`.
- Reenvio do mesmo `id` → `duplicate` (padrão do catálogo). Rota inexistente → `rejected`.
- Transações com o mesmo desenho do catálogo (SELECT … FOR UPDATE na rota ao compor; a unique de
  `(route_id, version_no)` converte a race residual em falha segura).

### Queries (`queries.ts`)

- `list`: keyset por `(name, id)`, filtros `weekday`/`driver_id`; `localities_count` =
  `array_length` da versão vigente; `producers_count` = produtores ativos nas localidades da versão
  vigente; `quality_active` = existe teste `enabled`; `active_total` = count de rotas da company.
- `editor`: universo de opções — `available_drivers` = memberships ativas com papel `driver` (reusa o
  desenho da consulta de roster do time no módulo `access`), `localities` ativas com
  `producers_count`; com `route_id`, inclui o estado atual do modelo.
- `model`: projeção read-only da tela 29.
- `changelog`: lê versões desc por `version_no` (cursor keyset), diffa consecutivas com
  `diffVersions` do core, resolve nomes de localidade **atuais** (aceito: histórico exibe o nome de
  hoje), achata em itens.
- `roster`: rota → `locality_ids` da versão vigente → `member_ids` das versões vigentes dessas
  localidades → produtores (o conjunto já é dos ativos, por construção do catálogo).

### Seam do Catálogo (ligado nesta fatia)

`hasRoutesReferencing(localityId)` em `catalog/service.ts` deixa de ser stub: vira consulta que
verifica se a localidade está presente em `locality_ids` da **versão vigente** de alguma rota da
company. Arquivar localidade referenciada → `rejected('locality is referenced by routes')` (o teste
do guard, hoje trivialmente verde, passa a ter o caso real).

### Montagem

`routesModule` montado em `/v1/routes` pelo `buildApp`, tudo sob `requireCompany` + papel `admin`
(comandos e consultas; `roster` é admin/sistema — a Coleta consumirá o service internamente).

## 5. SDK e Web

- **SDK** (`packages/sdk/src/routes.ts`): `sdk.routes.create/describe/composeLocalities/configureQuality`
  + `list/editor/model/changelog/roster`, tipos re-exportados dos contratos — molde de `catalog.ts`.
- **Web** (`apps/web/src/features/routes/`):
  - `RoutesList` (tela 24) — linhas dia/nome/motorista/contagens + selo Qualidade, filtros
    `weekday`/motorista, badge "X rotas ativas" (`active_total`), botão "Nova rota", clique → detalhe.
  - `RouteEditor` (tela 25) — nome, dia (select), motorista + substituto (selects de
    `available_drivers`), toggle multi-seleção de localidades (com nº de produtores), cartões dos 3
    testes (switch + evidência segmentada `Não pedir/Foto/Vídeo`), resumo dinâmico ("Formulário de
    qualidade ativo · N testes" / "Exame desativado nesta rota"), e o botão único **"Salvar rota"**
    que **diffa o estado do editor** e dispara só os comandos com efeito (`describe` /
    `compose-localities` / `configure-quality`; na criação, `create` único). Copy do efeito de
    composição: "vale a partir de agora; coletas já feitas continuam como estavam".
  - `RouteDetail` (tela 29 parcial) — cartões Localidades/Motorista/Exame (via `model`) + painel
    "O que mudou nesta rota" (via `changelog`, frases montadas no cliente, vazio = "Sem alterações
    registradas"), botão "Editar rota". O bloco de instância (valores, corrigir, finalizar) chega com
    a fatia de Coleta.
  - Rotas: `/rotas` (lista), `/rotas/nova` (editor), `/rotas/:routeId` (detalhe),
    `/rotas/:routeId/editar` (editor) — UUIDv7 na URL (decidido no contrato).
  - Navegação: link "Rotas" no nav principal (`App.tsx`), padrão das features existentes
    (`useSdk()`, TanStack Query, sem singleton).

## 6. Testes (TDD — teste antes da implementação, sempre)

| Camada | Suíte | Cobre |
| --- | --- | --- |
| contracts | `packages/contracts/test/routes.test.ts` | parse/reject dos comandos e DTOs (molde de `catalog.test.ts`) |
| core | `packages/core/test/routes-composition.test.ts` | diff conjunto-alvo, alvo igual = null, genesis, diffVersions |
| api | `modules/routes/service.test.ts` (Testcontainers) | create/describe/compose/configure: versiona × não versiona, duplicate, hard rejects, race da unique |
| api | `modules/routes/queries.test.ts` (Testcontainers) | list (cursor/filtros/contagens), editor, model, changelog (derivação + paginação), roster (interseção com catálogo) |
| api | `test/routes-http.test.ts` (full stack) | comandos/consultas via HTTP com guard de papel; 400 malformado |
| api | `catalog/service.test.ts` (existente) | novo caso: arquivar localidade referenciada por rota → rejected |
| web | `features/routes/*.test.tsx` | lista (filtros/badge), editor (diff do salvar → comandos certos), detalhe (changelog + vazio) |

## 7. Verificação de ponta a ponta

1. `pnpm --filter @coleta/api test` + `typecheck` + `lint` (Docker de pé) e `pnpm --filter @coleta/web test`.
2. Smoke manual: `docker compose up -d postgres` → migrate + seed → API dev + web dev → login
   (`000000`) → criar rota com 2 localidades → editar composição (remover 1, adicionar outra) →
   changelog mostra add/remove → `GET /v1/routes/roster` responde os produtores ativos → arquivar
   localidade em uso pelo Catálogo → bloqueado.
3. Grep de sanidade: nenhum `media_id` no contrato/schema/UI; nenhum status de execução em
   `routes/list`.
