# Contrato — Domínio Qualidade (módulo opcional)

> Casos de uso (comandos de escrita) e consultas (leitura) do controle de qualidade do leite na parada. Comandos: `POST /v1/quality/<action>` (online) ou no lote do `POST /v1/sync/push` (offline); consultas: `GET /v1/quality/<action>` (online) ou pull unificado (motorista). Ver fundamentos em [`../dominios.md`](../dominios.md) e convenções/marcadores em [`00-indice.md`](./00-indice.md).
>
> Convenções (decididas — ver "Regras transversais" e princípio 7 em `dominios.md`): `company` e papéis vêm do **token** (nunca do payload); **origem/autor carimbados** pelo servidor pelo papel-de-ação do comando; **identidade + idempotência por um único UUIDv7 do cliente** (o `id` do write — sem `command_id` à parte); ids são **opacos** ao usuário. Comando de campo via **outbox** (📴).
>
> **Módulo opcional.** Tela 07-qualidade (motorista) + configuração **dona** em Rotas (tela 25, ver [`rotas.md`](./rotas.md) `routes/configure-quality`). O sistema funciona **sem ele**: config sem testes ativos = sem exame de qualidade.

---

## Modelo (decisões fechadas)

- **Submissão = agregado próprio** (`submission_id`), **ligada à localidade** (`run_id` + `locality_id` + tipo), feita **pelo motorista** durante a run.
- **Desacoplada do ledger de Coleta:** a coleta finaliza independente da qualidade; qualidade pendente é **projeção própria**, não evento do ledger de litros.
- A **config** (dona em Rotas, **congelada no snapshot** do run) define quais testes estão ativos por localidade e o **tipo de evidência** a capturar; o form é **100% data-driven** por essa config. Qualidade é **100% soft, sem nenhuma trava**: faltante (teste ou evidência) = pendência **registrada + sinalizada**, **nunca bloqueia** o save nem o finalizar — alinhado ao princípio offline-first "aceita-e-sinaliza" (como geo e temperatura).
- **Análise de qualidade por produtor é fase futura** (fora do run, fora do app do motorista) — **não** entra neste contrato.

---

## Agregado
- **Submissão de qualidade** — `aggregate_id = submission_id` (UUIDv7 do cliente). Identidade é o UUID; a tupla `(run_id, locality_id)` é descritiva (o "endereço" da parada), sem índice único.
- A submissão referencia a **config congelada no snapshot do run** (ver `collection/start` em [`coleta.md`](./coleta.md)) — fonte de verdade para saber quais testes eram exigidos no momento.
- **Submissão "atual" por `(run_id, locality_id)` = o último da cadeia `supersedes_id`.** Editar uma submissão já salva não muta a anterior: cria uma **nova submissão** que aponta `supersedes_id` para a anterior (mesmo padrão de causalidade do ledger de Coleta). Imutável, mantém histórico, funciona offline (append).

---

## Comandos (escrita)

> Campos comuns: `id` (UUIDv7 do cliente = **identidade do write + chave de idempotência**, = `submission_id`), `type` (= `quality/submit`), `occurred_at` (cliente), `aggregate_id` (= `submission_id`). `origin`/`author`/`company` **não** vão no payload — carimbados pelo servidor.

### `quality/submit` · POST /v1/quality/submit · papel-de-ação: driver · 📴 📤
- **Payload:** `id` (= `submission_id`), `run_id`, `locality_id`, `supersedes_id?` (= `submission_id` da submissão anterior da mesma parada, quando re-submete/edita), `temperature_c?` (decimal, 0–12, 1 casa), `alizarol?` (`stable | curdled`), `ph?` (decimal), `evidence?[]` { `test` (`temperature | alizarol | ph`), `type` (`photo | video`), `media_id` }.
- Só os campos dos testes **ativos** na config (subset variável) — **um comando flexível**, não endpoint por teste.
- **Efeito:** grava o controle de qualidade da parada (`run_id` + `locality_id`). Quando `supersedes_id` está presente, encadeia sobre a submissão anterior (a atual passa a ser esta — ver Agregado).
- **Validação temperatura (soft):** temperatura **acima do ideal** é **registrada + sinalizada** (nunca bloqueia, Q17).
- **Validação evidência — ✅ resolvido (SOFT, sem trava local):** a config diz **o que capturar** (`evidence: none | photo | video`), mas evidência faltante **NÃO bloqueia** o save na tela 07. É **registrada + sinalizada como pendência** e o `quality/submit` é criado normalmente — mesmo princípio offline-first "aceita-e-sinaliza" (como geo e temperatura).
- **Idempotência:** o próprio `submission_id` (= `id` do write); reenvio = duplicado (no-op).

---

## Consultas / projeções (leitura)

### `quality/route-config` · GET /v1/quality/route-config · 📴 (motorista) · papel-de-ação: driver/admin
- **Origem:** motorista **lê do snapshot do run** (sem rede); admin lê via `routes/editor` (ver [`rotas.md`](./rotas.md)). A config é **dona em Rotas** (`routes/configure-quality`); aqui é **leitura** para renderizar o form. Pode integrar o **pull unificado**.
- **DTO:** por teste { `type` (`temperature | alizarol | ph`), `active`, `evidence` (`none | photo | video`), `instructional_video?` { `media_id`, `title`, `duration` } }.
- **Telas:** 07-qualidade (render do form, motorista), 25-rota-editar (config, admin).

### `quality/run-submissions` · GET /v1/quality/run-submissions · 📴 · papel-de-ação: driver
- Reentrada/edição de submissões e sinalização **informativa** de pendência de qualidade (nunca bloqueia nada).
- **DTO — ✅ resolvido (formato firmado):** por localidade { `locality_id`, `status` (`pending | saved`), `summary_values` { `temperature_c?`, `alizarol?`, `ph?` }, `evidence_count` }. O `status` é **informativo** (sinaliza pendência), não alimenta nenhuma trava.
- **Telas:** alimenta o **atalho de qualidade na tela 05-localidade** (status `pending`/`saved`) — sinalização informativa.

---

## Mídia (📤)

- Evidência **foto/vídeo** sobe pela **lane de mídia** separada (ver [`midia.md`](./midia.md)); cada anexo gera `media_id` referenciado em `evidence[]`. O binário **não** trafega na outbox.
- O **vídeo instrutivo** (da config) é mídia de **leitura** da biblioteca, **não** upload do motorista.

---

## Estado vazio

- Config **sem testes ativos** → "Sem exame de qualidade" (a tela 07 some / permite voltar à coleta). Concretiza o caráter **opcional** do módulo.

---

## Pendências / a grilar

- ✅ **Evidência** = **SOFT, sem trava local** (revisão): a config diz **o que capturar** (`evidence: none | photo | video`), mas evidência faltante **NÃO bloqueia** o save da tela 07 — é registrada + sinalizada como pendência. Mesmo princípio offline-first "aceita-e-sinaliza" (como geo e temperatura).
- ✅ **Reentrada/edição** = **encadeia por `supersedes_id`**: nova submissão que substitui a anterior; o último da cadeia é a submissão atual da parada. Imutável, mantém histórico, funciona offline (append).
- ✅ **Formato de `quality/run-submissions`** firmado: por localidade `{ locality_id, status, summary_values { temperature_c?, alizarol?, ph? }, evidence_count }` — `status` é informativo (não alimenta trava).
- ✅ **Gate / quem calcula** = **resolvido por REMOÇÃO** (revisão): o gate de finalizar foi removido por completo (otimização prematura). Não há mais flag `block_finalize`, nem cálculo cliente-offline, nem revalidação no servidor no `collection/finalize`. **Qualidade é 100% soft e NUNCA bloqueia finalizar.**
