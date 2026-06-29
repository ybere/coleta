# Contrato — Domínio Qualidade (módulo opcional)

> Casos de uso (comandos de escrita) e consultas (leitura) do controle de qualidade do leite na parada. Comandos: `POST /v1/quality/<action>` (online) ou no lote do `POST /v1/sync/push` (offline); consultas: `GET /v1/quality/<action>` (online) ou pull unificado (motorista). Ver fundamentos em [`../dominios.md`](../dominios.md) e convenções/marcadores em [`00-indice.md`](./00-indice.md).
>
> Convenções (decididas — ver "Regras transversais" e princípio 7 em `dominios.md`): `company` e papéis vêm do **token** (nunca do payload); **origem/autor carimbados** pelo servidor pelo papel-de-ação do comando; **identidade + idempotência por um único UUIDv7 do cliente** (o `id` do write — sem `command_id` à parte); ids são **opacos** ao usuário. Comando de campo via **outbox** (📴).
>
> **Módulo opcional.** Tela 07-qualidade (motorista) + configuração **dona** em Rotas (tela 25, ver [`rotas.md`](./rotas.md) `routes/configure-quality`). O sistema funciona **sem ele**: config sem testes ativos = sem exame de qualidade.

---

## Modelo (decisões fechadas)

- **Submissão = agregado próprio** (`submission_id`), **ligada à localidade** (`run_id` + `localidade_id` + tipo), feita **pelo motorista** durante a run.
- **Desacoplada do ledger de Coleta:** a coleta finaliza independente da qualidade; qualidade pendente é **projeção própria**, não evento do ledger de litros.
- A **config** (dona em Rotas, **congelada no snapshot** do run) define quais tipos são exigidos por localidade; o form é **100% data-driven** por essa config. Faltante = pendência **sinalizada**, **não bloqueia** finalizar por padrão; flag opcional `bloquear_finalizar` (default `false`) — quando ligada, exige as submissões obrigatórias p/ finalizar, aplicável **mesmo offline** (a config viaja no snapshot).
- **Análise de qualidade por produtor é fase futura** (fora do run, fora do app do motorista) — **não** entra neste contrato.

---

## Agregado
- **Submissão de qualidade** — `aggregate_id = submission_id` (UUIDv7 do cliente). Identidade é o UUID; a tupla `(run_id, localidade_id)` é descritiva (o "endereço" da parada), sem índice único.
- A submissão referencia a **config congelada no snapshot do run** (ver `collection/start` em [`coleta.md`](./coleta.md)) — fonte de verdade para saber quais testes eram exigidos no momento.
- **Submissão "atual" por `(run_id, localidade_id)` = o último da cadeia `substitui_id`.** Editar uma submissão já salva não muta a anterior: cria uma **nova submissão** que aponta `substitui_id` para a anterior (mesmo padrão de causalidade do ledger de Coleta). Imutável, mantém histórico, funciona offline (append).

---

## Comandos (escrita)

> Campos comuns: `id` (UUIDv7 do cliente = **identidade do write + chave de idempotência**, = `submission_id`), `type` (= `quality/submit`), `occurred_at` (cliente), `aggregate_id` (= `submission_id`). `origem`/`autor`/`company` **não** vão no payload — carimbados pelo servidor.

### `quality/submit` · POST /v1/quality/submit · papel-de-ação: motorista · 📴 📤
- **Payload:** `id` (= `submission_id`), `run_id`, `localidade_id`, `substitui_id?` (= `submission_id` da submissão anterior da mesma parada, quando re-submete/edita), `temperatura_c?` (decimal, 0–12, 1 casa), `alizarol?` (`estavel | coalhou`), `ph?` (decimal), `evidencias?[]` { `teste` (`temperatura | alizarol | ph`), `tipo` (`foto | video`), `media_id` }.
- Só os campos dos testes **ativos** na config (subset variável) — **um comando flexível**, não endpoint por teste.
- **Efeito:** grava o controle de qualidade da parada (`run_id` + `localidade_id`). Quando `substitui_id` está presente, encadeia sobre a submissão anterior (a atual passa a ser esta — ver Agregado).
- **Validação temperatura (soft):** temperatura **acima do ideal** é **registrada + sinalizada** (nunca bloqueia, Q17).
- **Validação evidência — ✅ resolvido (hard local):** quando a config marca a evidência como **obrigatória**, a **tela 07 BLOQUEIA o save da submissão até anexar** (validação de formulário no **cliente**, não é rede). É bloqueio **local de UI**, **não** um hard reject de servidor: a outbox e o offline-first do transporte seguem normais; o comando `quality/submit` só é **criado** quando a evidência obrigatória está presente.
- **Idempotência:** o próprio `submission_id` (= `id` do write); reenvio = duplicado (no-op).

---

## Consultas / projeções (leitura)

### `quality/route-config` · GET /v1/quality/route-config · 📴 (motorista) · papel-de-ação: motorista/admin
- **Origem:** motorista **lê do snapshot do run** (sem rede); admin lê via `routes/editor` (ver [`rotas.md`](./rotas.md)). A config é **dona em Rotas** (`routes/configure-quality`); aqui é **leitura** para renderizar o form. Pode integrar o **pull unificado**.
- **DTO:** por teste { `tipo` (`temperatura | alizarol | ph`), `ativo`, `evidencia` (`nenhuma | foto | video`), `video_instrutivo?` { `media_id`, `titulo`, `duracao` } }, `bloquear_finalizar`.
- **Telas:** 07-qualidade (render do form, motorista), 25-rota-editar (config, admin).

### `quality/run-submissions` · GET /v1/quality/run-submissions · 📴 · papel-de-ação: motorista
- Reentrada/edição de submissões e cálculo da pendência de qualidade.
- **DTO — ✅ resolvido (formato firmado):** por localidade { `localidade_id`, `status` (`pendente | salva`), `valores_resumidos` { `temperatura_c?`, `alizarol?`, `ph?` }, `evidencias_count`, `obrigatorias_faltantes[]` }. O campo `obrigatorias_faltantes[]` é o que alimenta o **cálculo do gate no cliente**.
- **Telas:** alimenta o **atalho de qualidade na tela 05-localidade** (status `pendente`/`salva`) e o cálculo de pendência p/ `bloquear_finalizar`.

---

## Mídia (📤)

- Evidência **foto/vídeo** sobe pela **lane de mídia** separada (ver [`midia.md`](./midia.md)); cada anexo gera `media_id` referenciado em `evidencias[]`. O binário **não** trafega na outbox.
- O **vídeo instrutivo** (da config) é mídia de **leitura** da biblioteca, **não** upload do motorista.

---

## Estado vazio

- Config **sem testes ativos** → "Sem exame de qualidade" (a tela 07 some / permite voltar à coleta). Concretiza o caráter **opcional** do módulo.

---

## Pendências / a grilar

- ✅ **Evidência obrigatória** = **hard local**: a tela 07 bloqueia o save da submissão até anexar a evidência obrigatória (validação de formulário no cliente, não hard reject de servidor; outbox/offline-first seguem normais).
- ✅ **Reentrada/edição** = **encadeia por `substitui_id`**: nova submissão que substitui a anterior; o último da cadeia é a submissão atual da parada. Imutável, mantém histórico, funciona offline (append).
- ✅ **Formato de `quality/run-submissions`** firmado: por localidade `{ localidade_id, status, valores_resumidos { temperatura_c?, alizarol?, ph? }, evidencias_count, obrigatorias_faltantes[] }`.
- ✅ **Gate `bloquear_finalizar`** = **cliente offline + servidor revalida**: o cliente calcula a pendência offline (config congelada no snapshot × submissões locais) p/ bloquear o finalize mesmo sem sinal; o servidor revalida no `collection/finalize` (fonte de verdade) — faltando submissão obrigatória com a flag ligada → finalize rejeitado/sinalizado.
