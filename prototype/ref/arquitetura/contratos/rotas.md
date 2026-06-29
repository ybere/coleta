# Contrato — Domínio Rotas (modelos de rota + origem do snapshot da Coleta)

> Casos de uso (comandos de escrita) e consultas (leitura) do **modelo de rota**: o desenho estável (localidades, motorista, dia da semana, qualidade) do qual a Coleta tira um **snapshot congelado** ao iniciar. Comandos: `POST /v1/routes/<action>` (online) ou no lote do `POST /v1/sync/push` (offline); consultas: `GET /v1/routes/<action>` (online) ou pull unificado (motorista). Ver fundamentos em [`../dominios.md`](../dominios.md) e convenções em [`00-indice.md`](./00-indice.md).
>
> Convenções (decididas — ver "Regras transversais" e princípio 7 em `dominios.md`): `company` e papéis vêm do **token** (nunca do payload); **origem/autor carimbados** pelo servidor pelo papel-de-ação do comando; **identidade + idempotência por um único UUIDv7 do cliente** (o `id` da entidade/evento do write — sem `command_id` à parte); ids são **opacos** ao usuário e ficam **fora do path** (vão em query/body; `rota_id` por query, ex.: `GET /v1/routes/model?route_id=…`) — endereçamento por **UUIDv7 interno**, sem slug (convenção 1 do índice).

---

## Modelo

- **Comandos separados por efeito** (decisão fechada): `compose-localities` (add/remover localidade) → **NOVA VERSÃO** do modelo (append-only); `describe` (nome / dia da semana / motorista padrão + substituto) e `configure-quality` → **atualizam atributos SEM versionar** (só auditoria).
- `routes/roster(rota, data)` é **CONSULTA** (rota → localidades → produtores ativos), não escrita. É a base do snapshot ao iniciar e de coletas futuras.
- A run de **Coleta** SNAPSHOTA config + roster no `start` (ver [`coleta.md`](./coleta.md)) — mudanças futuras no modelo **não** reescrevem coletas passadas. A UI **NUNCA** expõe "versão": comunica só o **efeito** ("vale a partir de agora; coletas já feitas continuam como estavam") + log "o que mudou nesta rota". Uma rota por dia da semana (§3.5); a **config de qualidade é DONA aqui** (define só os tipos de teste / evidência a capturar por localidade — **sem nenhuma trava**).

---

## Comandos (escrita)

> Campos comuns a todos: `id` (UUIDv7 do cliente = **identidade do write + chave de idempotência**), `type` (= `<domain>/<action>`, ex.: `routes/compose-localities`), `occurred_at` (cliente), `aggregate_id` (= `rota_id`, salvo no `criar` onde `id` **é** o `rota_id`). `company`/`autor`/`origem` **não** vão no payload — carimbados pelo servidor. Marcação **versiona** × **não versiona** logo no título.

### `routes/create` · POST /v1/routes/create · papel-de-ação: admin · 🌐 online · **estado inicial**
- **Payload:** `id` (= `rota_id`), `nome`, `dia_semana`, `motorista_id`, `motorista_substituto_id?`, `localidades_ids[]`, `qualidade` { `testes[]` { `tipo`: `temperatura | alizarol | ph`, `ligado`, `evidencia`: `nao_pedir | foto | video`, `media_id?` 📤 } }.
- **Efeito:** cria o modelo de rota em seu estado inicial (primeira versão implícita). Changelog inicia com **"Rota criada"** (`tipo: init`). A UI não nomeia "versão 1".
- **Idempotência:** o próprio `rota_id` (= `id` do write); reenvio = duplicado (no-op).

### `routes/describe` · POST /v1/routes/describe · papel-de-ação: admin · **NÃO VERSIONA**
- **Payload:** `id` (= `rota_id`), `nome?`, `dia_semana?`, `motorista_id?`, `motorista_substituto_id?`.
- **Efeito:** atualiza atributos descritivos **sem** criar nova versão do modelo. **Só auditoria** (não entra no changelog "o que mudou nesta rota" como add/rem). Não afeta runs já iniciadas (snapshot manda).

### `routes/compose-localities` · POST /v1/routes/compose-localities · papel-de-ação: admin · **VERSIONA** (append-only → nova versão)
- **Payload:** `id` (= `evento_id` desta composição), `rota_id`, `localidades_ids[]` (**conjunto-alvo**; o backend **diffa** contra a composição vigente para gerar o changelog `add`/`rem`).
- **Efeito:** nova versão do modelo (append-only). **Produtores ativos da localidade entram automaticamente** (F12) via `routes/roster`. O efeito é comunicado **sem "versão"** ("vale a partir de agora; coletas já feitas continuam como estavam"). Alimenta o changelog humano da tela 29.

### `routes/configure-quality` · POST /v1/routes/configure-quality · papel-de-ação: admin · **NÃO VERSIONA**
- **Payload:** `id` (= `evento_id`), `rota_id`, `testes[]` { `tipo`, `ligado`, `evidencia`, `media_id?` 📤 }.
- **Efeito:** atualiza a config de qualidade do modelo **sem** versionar (só auditoria). É a fonte que dirige o formulário de qualidade por localidade (ver [`qualidade.md`](./qualidade.md)).
- ✅ **UI na tela 25 (resolvido):** a tela expõe o **campo "motorista substituto"** (`motorista_substituto_id`, em `routes/describe`).

> **Nota de agrupamento (tela 25):** a tela tem um único botão **"Salvar rota"**, mas o front **diffa** o estado do editor e dispara só `routes/describe` / `routes/compose-localities` / `routes/configure-quality` conforme o **efeito** de cada mudança — preservando a auditoria correta (versiona × não versiona). Não existe um comando "salvar tudo".
>
> **Ações de status** (finalizar / reabrir) pertencem ao domínio **Coleta** — ver [`coleta.md`](./coleta.md). Não são comandos de Rotas.

---

## Consultas / projeções (leitura)

> O modelo de rota é estável; as consultas refletem a **composição vigente** + atributos. "Status de execução" (andamento/finalizada) **não** mora aqui — é Painel/Coleta.

### `routes/list` · GET /v1/routes/list · papel-de-ação: admin · 🔁 (tela 24 — lista + contador)
- **Parâmetros:** `dia_semana?`, `motorista_id?`, `cursor?`, `limit?`.
- **DTO:** envelope **`{ items[], next_cursor }`** (cursor keyset — **convenção 6**). Item: `{ rota_id, dia_semana, nome, motorista { id, nome }, qtd_localidades, qtd_produtores, qualidade_ativa: bool }`. `next_cursor` ausente/nulo = fim.
- **Contador de UI:** `total_ativas` — **campo próprio** (badge "X rotas ativas"), **não** é metadado de paginação; convive com o cursor (não é contagem da página).
- ⚠ **NÃO** incluir "status atual" (execução) aqui — pertence ao **Painel/Coleta** (tela 13, ver [`composicoes.md`](./composicoes.md)), não ao modelo.

### `routes/editor` · GET /v1/routes/editor · papel-de-ação: admin · (tela 25)
- **DTO:** `{ nome, dia_semana, opcoes_dia[], motorista_id, motoristas_disponiveis[] { id, nome }, motorista_substituto_id?, localidades[] { id, nome, qtd_produtores, selecionada: bool }, qualidade { testes[] { tipo, ligado, evidencia, video? { media_id, titulo, duracao } } } }`.
- **Efeito:** traz **tudo numa chamada** — popula o editor sem chamadas auxiliares.
- **Nota:** `motorista_substituto_id` deste DTO alimenta o **campo "motorista substituto"** da tela 25.

### `routes/model` · GET /v1/routes/model · papel-de-ação: admin · (tela 29 — cartão "Localidades / Exame")
- **DTO:** `{ localidades[], motorista, qualidade { ativo, qtd_testes, testes[] } }`.
- **Nota:** vale para **todas as coletas** da rota (é o modelo, não uma run específica).

### `routes/changelog` · GET /v1/routes/changelog · papel-de-ação: admin · 🌐 (tela 29 — "O que mudou nesta rota")
- **Parâmetros:** `rota_id`, `cursor?`, `limit?`.
- **DTO:** envelope **`{ items[], next_cursor }`** (cursor keyset — **convenção 6**, histórico append-only). Item: `{ tipo: add | rem | init, texto (humano, ex.: "Recanto do Vale foi adicionada à rota"), data }`. `next_cursor` ausente/nulo = fim.
- **Estado vazio:** `items: []` → "Sem alterações registradas".
- **Nota:** **SEM número de versão** — só o histórico humano dos efeitos de composição.

### `routes/roster` · GET /v1/routes/roster · papel-de-ação: admin / sistema · (consulta — base do snapshot ao iniciar e de coletas futuras)
- **Parâmetros:** `rota_id`, `data`.
- **DTO:** `{ produtores[] { produtor_id, nome, localidade_id, localidade_nome, ativo } }` = membros das **versões vigentes das localidades** ∩ **produtores ativos** (ver [`catalogo.md`](./catalogo.md)).
- ⚠ Numa run **já iniciada** o roster vem do **SNAPSHOT da run**, não desta consulta ao vivo (ver `collection/start` em [`coleta.md`](./coleta.md)).

---

## Mídia

- Vídeo instrutivo por teste de qualidade referenciado por `media_id` 📤 (origem: **biblioteca** — ver [`midia.md`](./midia.md)).
- Seleção via **deep-link** à biblioteca: `28-biblioteca?pick=<teste>&return=` (volta com o `media_id` escolhido).

---

## Pendências / a grilar

- ✅ **UI de `motorista_substituto_id` (resolvido):** a **tela 25 expõe** o **campo "motorista substituto"** (`motorista_substituto_id`, em `routes/describe`), alimentado pelo DTO de `routes/editor`.
- ✅ **Endereçamento (resolvido):** usa-se o **`rota_id` (UUIDv7) interno** como parâmetro — na API em query/body (ex.: `GET /v1/routes/model?route_id=…`) e na URL da Central quando o deep-link exigir. **Sem slug nem handle público** (ferramenta interna autenticada; o vazamento de timestamp do UUIDv7 é risco aceito). Ver convenção 1 do índice.
- ✅ **`routes/compose-localities` conjunto-alvo × operações add/remove (resolvido):** o payload é o **conjunto-alvo** de `localidades_ids[]` e o **backend diffa** contra a composição vigente para gerar o changelog `add`/`rem` — **sem** operações add/remove explícitas. Casa com o botão único **"Salvar rota"** da tela 25.
- ✅ **Status de execução fora de `routes/list` (resolvido):** confirmado. `routes/list` traz só o **modelo estável** (localidades, motorista, dia, qualidade); o **status de execução** (andamento/finalizada/reaberta) vive **só no Painel** (`dashboard/daily`, ver [`composicoes.md`](./composicoes.md)) — **fonte única**, a lista **nunca** duplica esse estado.
- ✅ **Paginação de `routes/list` (resolvido):** a lista de rotas segue a **convenção 6** — **cursor keyset**, envelope `{ items[], next_cursor }`, params `cursor?`/`limit?`. `total_ativas` permanece como **contador de UI** à parte (não é metadado de paginação).
- ✅ **Paginação de `routes/changelog` (resolvido):** histórico append-only segue a **convenção 6** — **cursor keyset**, envelope `{ items[], next_cursor }`, params `cursor?`/`limit?`. Estado vazio = `items: []`.
- ✅ **`routes/editor` × `routes/model` (resolvido):** **mantidos separados** — `editor` hidrata o formulário (tela 25) com o **universo de opções** (`motoristas_disponiveis[]`, `localidades[]` com flag `selecionada`); `model` é projeção read-only (tela 29) e **fonte do agregador** `routes/detail`. Necessidades distintas; não fundir.
