# Contrato — Domínio Coleta (run + ledger + reconciliação)

> Casos de uso (comandos de escrita) e consultas (leitura) do domínio mais rico. Comandos por `POST /v1/collection/<action>` (admin online) ou no lote do `POST /v1/sync/push` (motorista offline); consultas por `GET /v1/collection/<action>` (online) ou pull unificado (motorista). Ver fundamentos em [`../dominios.md`](../dominios.md).
>
> Convenções (decididas — ver "Regras transversais" e princípio 7 em `dominios.md`): `company` e papéis vêm do **token** (nunca do payload); **origem/autor carimbados** pelo servidor pelo papel-de-ação do comando; **identidade + idempotência por um único UUIDv7 do cliente** (o id do evento/entidade do write — sem `command_id` à parte); ordenação por `aggregate_id` + sequência; projeção por **causalidade explícita** (`substitui_id`), nunca relógio.

---

## Agregado
- **Run de coleta** — `aggregate_id = run_id` (UUIDv7 do cliente). Identidade é o UUID; a tupla `(company, rota, data, motorista)` é descritiva, sem índice único (C7).
- O run carrega o **snapshot congelado** no `collection/start` (roster resolvido + ref da rota + config de qualidade). É a fonte de verdade para exibir/corrigir o passado (§3.6).

---

## Comandos (escrita)

> Campos comuns a todos: `id` (UUIDv7 do cliente = **identidade do write + chave de idempotência**), `type` (no formato `<domain>/<action>`, ex.: `collection/record-liters`), `occurred_at` (cliente), `aggregate_id` (= `run_id`, salvo onde indicado). O `id` **é** o id do evento/entidade que o write cria — `run_id` no `collection/start`, `avulsa_id` ao criar avulsa, `evento_id` nos appends de ledger; em transições (`collection/finalize`/`collection/reopen`/`collection/confirm-delivery`/`collection/link-loose`/`collection/resolve-conflict`) é o id do **evento** resultante. `origem`/`autor`/`company` **não** vão no payload — carimbados pelo servidor.

### collection/start · POST /v1/collection/start · papel-de-ação: motorista
- **Payload:** `run_id`, `rota_id`, `data`, `snapshot`, `inicio`.
- **Snapshot (identidade de exibição denormalizada, congelada):** `{ produtores[] { produtor_id, nome, localidade_id, localidade_nome }, rota_ref { rota_id, versao }, qualidade_config { ... } }`. Congela o que será **exibido**: offline mostra nomes sem lookup e o histórico reflete o que foi mostrado, **imune a renomeações futuras** no Catálogo.
- **Efeito:** cria o run em estado *em andamento* com o snapshot. Primeiro comando da sequência.
- **Idempotência:** o próprio `run_id` (= `id` do write); reenvio do mesmo `run_id` = duplicado (no-op).

### collection/record-liters · POST /v1/collection/record-liters · papel-de-ação: motorista
- **Payload:** `evento_id`, `run_id`, `produtor_id`, `litros` (inteiro ≥ 0), `geo`, `substitui_id?` (quando re-registra em campo).
- **`geo`:** `{ lat, lng (≈6 casas decimais), accuracy_m, captured_at }`.
- **Bulk "atribuir 0 a todos" (tela 05):** **não** é comando em lote — expande para **N eventos** `collection/record-liters(0)`, um por produtor, cada um com seu `evento_id`/cadeia própria. Ledger uniforme.
- **Soft-flags:** `geo` **fora do esperado** (distância > raio configurável da localidade esperada, default ~500m, **OU** `accuracy_m` acima do limiar) → aceito + sinalizado (**sempre soft**: registra + sinaliza, nunca bloqueia, Q17). Evento para run já finalizado → aceito + "lançado após finalização", **não auto-aplica** (admin decide, F6).
- **Efeito:** evento imutável no ledger; se `substitui_id`, encadeia (último da cadeia = valor atual).

### collection/correct-value · POST /v1/collection/correct-value · papel-de-ação: admin (origem=laticínio)
- **Payload:** `evento_id`, `run_id`, `produtor_id`, `litros` (inteiro ≥ 0; 0 = "excluir"), `substitui_id` (obrigatório).
- **Efeito:** evento origem=admin que substitui o anterior. Permitido **com rota fechada** (§3.1). Motorista não é notificado.

### collection/record-loose · POST /v1/collection/record-loose · papel-de-ação: motorista
- **Payload:** `avulsa_id`, `run_id?`, `litros` (inteiro **> 0**), `nota`, `geo`, `localidade_id?`.
- **`geo`:** `{ lat, lng (≈6 casas decimais), accuracy_m, captured_at }` — "fora do esperado" e tratamento **sempre soft** idênticos a `record-liters` (nunca bloqueia, Q17).
- **Efeito:** registro provisório **não atribuído**; **não conta no total** até vínculo (C6). Vai para a fila de revisão.

### collection/link-loose · POST /v1/collection/link-loose · papel-de-ação: admin
- **Payload:** `avulsa_id` + **exclusivamente um dos dois**: `produtor_id` (vincular a produtor existente) **XOR** `novo_produtor` { nome, `localidade_id`, telefone?, ativo } (cria o produtor via Catálogo e vincula). Informar ambos ou nenhum → rejeitado/malformado. (Localidade obrigatória — produtor pertence a 1 localidade.)
- **Efeito:** emite evento origem=admin atribuindo os litros ao produtor no run/data da captura → passa a contar. Avulsa mantém vínculo p/ auditoria. Se vier `novo_produtor`, o backend cria o produtor (via comando do Catálogo, ex.: `catalog/create-producer`) **antes** de vincular, numa só transação atômica.

### collection/discard-loose · POST /v1/collection/discard-loose · papel-de-ação: admin
- **Payload:** `avulsa_id`, `motivo?`. **Efeito:** marca descartada (soft); nunca conta.

### collection/finalize · POST /v1/collection/finalize · papel-de-ação: motorista (ou admin, F5)
- **Payload:** `run_id`, `confirmacao: true`.
- **Efeito:** fecha o run (**hard** p/ motorista — app bloqueia novos registros). Não auto-zera os **não-registrados** (F3; ficam como "sem coleta"). Confirmação obrigatória (F5). Admin também pode finalizar run em aberto.

### collection/reopen · POST /v1/collection/reopen · papel-de-ação: admin
- **Payload:** `run_id`. **Efeito:** reabilita a entrada do motorista (volta a *em andamento*); painel mostra "reaberta" (§3.3).

### collection/confirm-delivery · POST /v1/collection/confirm-delivery · papel-de-ação: motorista
- **Payload:** `run_id`, `entregue: true`.
- **Efeito:** confirmação **opcional** e **posterior** à finalização (F14); separada do sync; nunca bloqueia. Reflete no Histórico (Entregue × Pendente).

### collection/resolve-conflict · POST /v1/collection/resolve-conflict · papel-de-ação: admin
- **Payload:** `produtor_id`, `data`, `escolha` { `evento_id` (uma das medições) **ou** `valor_laticinio` (inteiro) }.
- **Efeito:** grava evento origem=admin que substitui os demais runs daquele `(produtor, data)` (C3). Resolve a projeção de conflito.

---

## Consultas / projeções (leitura)

> Projeções derivadas do ledger por **causalidade explícita**. Várias **servem múltiplos componentes** (🔁). A composição **Painel** (tela 13) e o agregador **Detalhe da rota** (tela 29) vivem em [`composicoes.md`](./composicoes.md) — aqui ficam as projeções de Coleta que elas consomem.

### collection/current-value · GET /v1/collection/current-value · 🔁 📴
Último da cadeia `substitui_id` por produtor no run. **Base de quase tudo** (detalhe, painel, histórico, total).
- **DTO por produtor:** `{ produtor_id, valor_litros (null = não registrado), origem: motorista|laticinio, corrigido:bool, substitui_id? }`.

### collection/run-detail · GET /v1/collection/run-detail · 🔁
Detalhe da coleta de **uma data** (instância). Consumida pelo agregador `routes/detail` (tela 29).
- **Params:** `rota_id`, `data?` (default = coleta mais recente).
- **DTO:** `{ run_id, status: em_andamento|finalizada|reaberta|programada|nao_enviada, total_litros (rótulo Coletado|Parcial), qtd_produtores, qtd_produtores_com_valor, qtd_localidades, produtores[]{ produtor_id, nome, localidade, valor_litros|null, nao_registrado:bool, corrigido:bool, origem }, instancia{ data_iso, rotulo_amigavel, is_latest:bool } }`.

### collection/driver-history · GET /v1/collection/driver-history · 📴 (tela 11)
Hero de agregados + lista diária numa leitura (também listada em `composicoes.md`).
- **Params:** `periodo` (filtro por período).
- **DTO:** `{ resumo_semana{ total_litros, rotas_count, produtores_count, sparkline[] }, dias[]{ rota_id, data, rota_nome, produtores_count, obs?, total_litros, status: enviado|reaberta|conflito, is_hoje, entrega_status? } }`.

### collection/conflicts · GET /v1/collection/conflicts · 🔁 (tela 26)
Conflito = `(produtor, data)` com **2+ runs** sem override admin, **agrupados por dia**, com todas as medições. **Projeção** (sem entidade própria); dispara aviso (Notificações).
- **Params:** `de?`, `ate?` (intervalo de data).
- **DTO:** `{ dias[]{ data, contagem_produtores, conflitos[]{ produtor_id, nome, localidade, medicoes[]{ evento_id, motorista_nome, papel, hora, litros, selecionada_padrao:bool } } } }`.

### collection/loose-entries · GET /v1/collection/loose-entries · 🔁 (tela 27)
Avulsas não atribuídas (litros > 0), pendentes de vínculo; **não contam** no total até vínculo (C6).
- **Params:** `de?`, `ate?` (intervalo de data).
- **DTO:** `{ avulsas[]{ avulsa_id, data, hora, litros, motorista_nome, rota?, localidade_aproximada?, geo?, nota? }, total_litros_fora }`.

### collection/pending-counts · GET /v1/collection/pending-counts · 🔁
**Uma** query de contadores servindo aba de pendências + sidebar (`.ni-badge`) + widget do Painel — evita números divergentes. Detalhada em [`composicoes.md`](./composicoes.md).
- **DTO:** `{ conflitos, avulsas, total }`.

---

## Pendências
- ✅ resolvido — Formato do `snapshot` (identidade de exibição denormalizada, congelada — ver `collection/start`) e do `geo` (`{ lat, lng, accuracy_m, captured_at }`; "fora do esperado" = distância > raio configurável default ~500m **OU** `accuracy_m` acima do limiar; sempre soft, nunca bloqueia, Q17).
- ✅ resolvido — **Bulk "atribuir 0 a todos"** (tela 05): expande para **N eventos** `collection/record-liters(0)`, um por produtor (sem comando em lote). Ledger uniforme.
- ✅ resolvido — Filtros das consultas de admin (online): `collection/conflicts` e `collection/loose-entries` por intervalo de data (`de?`, `ate?`); `collection/driver-history` por `periodo`. (Paginação já resolvida — cursor keyset, convenção 6; `collection/conflicts` e `collection/loose-entries` são agrupadas por dia e limitadas pelo conjunto pendente.)
- ✅ **Resolução de avulsa (resolvido):** `collection/link-loose` unifica *vincular a produtor existente* (`produtor_id`) e *criar-e-vincular* (`novo_produtor`) — mutuamente exclusivos; o backend cria o produtor via Catálogo e vincula atomicamente. `collection/discard-loose` permanece separado (resolução negativa, semântica distinta).
</content>
</invoke>
