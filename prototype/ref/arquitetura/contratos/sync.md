# Contrato — Sync (transporte offline-first)

> **Sync é transporte, não domínio.** Não tem comandos nem projeções próprias: carrega os **comandos tipados** de todos os domínios (na outbox) e entrega as **projeções** (no pull unificado). Aqui se detalha o **envelope** (push da outbox + pull unificado + lane de mídia) e os **DTOs de status** que a tela [`12-sync`](../../telas/12-sync.md) expõe à UI.
>
> Fundamentos decididos em [`../dominios.md`](../dominios.md) ("Fundamentos de contrato (envelope de sync)"). Convenções globais (identidade+idempotência por UUIDv7, tenant/autor pelo token, resultado offline-aware, marcadores) em [`00-indice.md`](./00-indice.md) — **não** se repetem aqui.

---

## Push — outbox de comandos tipados (`POST /v1/sync/push`) 📴

> **REST × lote:** o lote `POST /v1/sync/push` carrega comandos cujo corpo é **idêntico** ao do endpoint REST por ação equivalente (`POST /v1/<domain>/<action>`); sync é só **batching offline** sobre o **mesmo** contrato de comando. O **admin online** usa os endpoints REST por ação diretamente; o **motorista offline** usa o lote.

- A **outbox** = log **append-only ordenado** de comandos tipados (ex.: `collection/record-liters`, `collection/finalize`). Cada comando carrega: `id` (UUIDv7 do cliente = **identidade + idempotência**), `type` (= `<domain>/<action>`, ex.: `"collection/record-liters"`), `payload`, `occurred_at` (relógio do cliente), `aggregate_id` (**ordem causal por agregado**). Ator/empresa **não** viajam no payload — resolvidos no servidor pelo token.
- Push envia o **lote em ordem**; o servidor **dedup pelo `id`** e responde **resultado por comando**: `accepted` | `accepted-with-flag` | `duplicate` | `rejected(reason)`. **Decisão — aborta o lote no primeiro rejeitado:** ao **primeiro comando rejeitado**, o servidor **aborta o restante do lote** — os comandos seguintes **não são processados** (sem política de corte por agregado). O app **poda a outbox com precisão** (remove só o que foi confirmado), mantém o **rejeitado visível com motivo** e os **não-processados na outbox** para reenvio após correção. **Rejeitados ficam visíveis** (não somem).

**DTO de request**

```
{ commands[]{ id, type, payload, occurred_at, aggregate_id } }
```

**DTO de response**

```
{ results[]{ id, status: accepted|accepted-with-flag|duplicate|rejected, reason?, flags?[] } }
```

> `flags[]` = soft-flags do domínio (ex.: "geo fora do esperado", "lançado após finalização") que alimentam a fila de revisão. Ver os contratos de cada domínio para o significado de cada sinalização.

---

## Pull — unificado por cursor (`GET /v1/sync/pull?cursor=`) 🔁 📴

- **Um** endpoint; escopo derivado do **token** (empresa + papel). Internamente **composto por provedores de delta por domínio** (transporte só agrega) → o app faz **1 chamada** que serve vários componentes/telas de uma vez (🔁).
- **Cursor opaco:** vazio = **snapshot** do conjunto de trabalho ("antes do dia"); preenchido = **delta** desde então. Retorna **bundle agrupado por tipo de recurso** + `next_cursor`.

### Escopo do pull do motorista (conjunto de trabalho offline)

Bundle agrupado por tipo de recurso:

| Recurso | Conteúdo | Dono do delta |
|---|---|---|
| `routes[]` | **Todas as rotas próprias** (não só a de hoje) | Rotas |
| `roster[]` | Composição / **roster resolvido** por rota | Rotas |
| `producers[]` | **Produtores ativos** das localidades dessas rotas | Catálogo |
| `quality_config[]` | Config de qualidade que dirige o form | Qualidade |
| `notifications[]` | Avisos do motorista | Notificações |
| `history[]` | Histórico recente de runs | Coleta |
| `media_refs[]` | Mídia **referenciada** (binário dreina pela lane) | Mídia |

- **"Assumir rota de colega"** = **pull pontual** (exige sinal — C1), **fora** do pull inicial. Não vem no bundle do conjunto de trabalho.

**DTO de response**

```
{ bundle { routes[], roster[], producers[], quality_config[], notifications[], history[], media_refs[] },
  next_cursor }
```

---

## Lane de mídia (binários) 📤 — ver [`midia.md`](./midia.md)

- Binários sobem por **lane dedicada resumível**, chave `media_id`, **separada da outbox** de comandos. Comandos **referenciam `media_id`** e são **aceitos sem o binário** (referência pendente) — o resultado não espera o binário.
- Mídia **dreina oportunisticamente** (preferir wifi); **comandos têm prioridade**. Estado por upload: `pending | uploading | available | failed`. Detalhe do protocolo (URL pré-assinada, retomada) em [`midia.md`](./midia.md).

---

## DTOs de status expostos à UI (tela [`12-sync`](../../telas/12-sync.md))

> Leitura **local** do estado do envelope — não passam pela rede; descrevem o que a tela renderiza.

**`SyncStatusDTO`**

```
{ connectivity: offline | syncing | done }
```

**`OutboxStatusDTO`**

```
{ pending_count,
  items[]{ type, count, description, item_status: queued|uploading|sent|error },
  errors_count }
```

- `type` é o rótulo amigável agrupando comandos por categoria (ex.: `"coletas de leite"`, `"controle de qualidade"`, `"trajeto da rota"`).
- **Decisão — erro/retry por item:** o `OutboxStatusDTO` modela `item_status=error` e a tela 12 oferece **retry visível por item**; **rejeitados ficam visíveis com motivo**.

**`MediaLaneStatusDTO`**

```
{ uploads[]{ media_id, progress, state: pending|uploading|available|failed } }
```

- **Decisão — expor:** o `MediaLaneStatusDTO` é exibido na tela 12 (uploads `pending|uploading|available|failed`), para o usuário ver fotos/áudios/vídeos pendentes.

**`LastSyncDTO`**

```
{ last_sync_at, last_pull_at, last_pull_cursor }
```

- **Decisão — expor cursor de pull:** além de `last_sync_at` (escrita/push), o DTO carrega `last_pull_at` e `last_pull_cursor` para dar **visibilidade de leitura/pull** (o que já foi puxado), separada do push.

---

## Gatilho manual

- **"Tentar sincronizar agora"** = **flush da outbox + pull**. Protegido contra reentrância (`if syncing return`). **Retry automático** em background quando o sinal volta.
- Não é comando de domínio — não entra na outbox, não tem `id` nem resultado por comando.

---

> **Nota — Rastreamento:** o **heartbeat** de Rastreamento usa **outra lane best-effort** (não a outbox, não a lane de mídia). Não é comando do ledger e pode ser descartado sob perda de sinal — ver [`rastreamento.md`](./rastreamento.md).

---

## Pendências / a grilar ⚠

- **Erro/retry por item na UI:** ✅ resolvido — o `OutboxStatusDTO` modela `item_status=error` e a tela 12 oferece retry visível por item; rejeitados ficam visíveis com motivo.
- **Status dedicado da lane de mídia:** ✅ resolvido — expor `MediaLaneStatusDTO` na tela 12 (uploads pending/uploading/available/failed).
- **Exposição do cursor de pull:** ✅ resolvido — o `LastSyncDTO` separa `last_pull_at`/`last_pull_cursor` de `last_sync_at` para visibilidade de leitura/pull.
- **Tamanho de lote / paginação do pull:** ✅ resolvido — dimensões definidas (teto de itens por lote no push; delta do pull paginado por cursor parcial via `next_cursor`); **números a calibrar** na implementação.
- **Conflito de ordenação no lote:** ✅ resolvido — **aborta o lote no primeiro rejeitado** (os subsequentes não são processados); sem política de corte por agregado. Não-processados ficam na outbox para reenvio após correção.
