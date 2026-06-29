# Contrato — Sync (transporte offline-first)

> **Sync é transporte, não domínio.** Não tem comandos nem projeções próprias: carrega os **comandos tipados** de todos os domínios (na outbox) e entrega as **projeções** (no pull unificado). Aqui se detalha o **envelope** (push da outbox + pull unificado + lane de mídia) e os **DTOs de status** que a tela [`12-sync`](../../telas/12-sync.md) expõe à UI.
>
> Fundamentos decididos em [`../dominios.md`](../dominios.md) ("Fundamentos de contrato (envelope de sync)"). Convenções globais (identidade+idempotência por UUIDv7, tenant/autor pelo token, resultado offline-aware, marcadores) em [`00-indice.md`](./00-indice.md) — **não** se repetem aqui.

---

## Push — outbox de comandos tipados (`POST /v1/sync/push`) 📴

> **REST × lote:** o lote `POST /v1/sync/push` carrega comandos cujo corpo é **idêntico** ao do endpoint REST por ação equivalente (`POST /v1/<domain>/<action>`); sync é só **batching offline** sobre o **mesmo** contrato de comando. O **admin online** usa os endpoints REST por ação diretamente; o **motorista offline** usa o lote.

- A **outbox** = log **append-only ordenado** de comandos tipados (ex.: `collection/record-liters`, `collection/finalize`). Cada comando carrega: `id` (UUIDv7 do cliente = **identidade + idempotência**), `type` (= `<domain>/<action>`, ex.: `"collection/record-liters"`), `payload`, `occurred_at` (relógio do cliente), `aggregate_id` (**ordem causal por agregado**). Ator/empresa **não** viajam no payload — resolvidos no servidor pelo token.
- Push envia o **lote em ordem**; o servidor **dedup pelo `id`** e responde **resultado por comando**: `aceito` | `aceito-com-sinalização` | `duplicado` | `rejeitado(motivo)`. **Decisão — aborta o lote no primeiro rejeitado:** ao **primeiro comando rejeitado**, o servidor **aborta o restante do lote** — os comandos seguintes **não são processados** (sem política de corte por agregado). O app **poda a outbox com precisão** (remove só o que foi confirmado), mantém o **rejeitado visível com motivo** e os **não-processados na outbox** para reenvio após correção. **Rejeitados ficam visíveis** (não somem).

**DTO de request**

```
{ comandos[]{ id, type, payload, occurred_at, aggregate_id } }
```

**DTO de response**

```
{ resultados[]{ id, status: aceito|aceito-com-sinalizacao|duplicado|rejeitado, motivo?, sinalizacoes?[] } }
```

> `sinalizacoes[]` = soft-flags do domínio (ex.: "geo fora do esperado", "lançado após finalização") que alimentam a fila de revisão. Ver os contratos de cada domínio para o significado de cada sinalização.

---

## Pull — unificado por cursor (`GET /v1/sync/pull?cursor=`) 🔁 📴

- **Um** endpoint; escopo derivado do **token** (empresa + papel). Internamente **composto por provedores de delta por domínio** (transporte só agrega) → o app faz **1 chamada** que serve vários componentes/telas de uma vez (🔁).
- **Cursor opaco:** vazio = **snapshot** do conjunto de trabalho ("antes do dia"); preenchido = **delta** desde então. Retorna **bundle agrupado por tipo de recurso** + `proximo_cursor`.

### Escopo do pull do motorista (conjunto de trabalho offline)

Bundle agrupado por tipo de recurso:

| Recurso | Conteúdo | Dono do delta |
|---|---|---|
| `rotas[]` | **Todas as rotas próprias** (não só a de hoje) | Rotas |
| `roster[]` | Composição / **roster resolvido** por rota | Rotas |
| `produtores[]` | **Produtores ativos** das localidades dessas rotas | Catálogo |
| `qualidade_config[]` | Config de qualidade que dirige o form | Qualidade |
| `notificacoes[]` | Avisos do motorista | Notificações |
| `historico[]` | Histórico recente de runs | Coleta |
| `midia_refs[]` | Mídia **referenciada** (binário dreina pela lane) | Mídia |

- **"Assumir rota de colega"** = **pull pontual** (exige sinal — C1), **fora** do pull inicial. Não vem no bundle do conjunto de trabalho.

**DTO de response**

```
{ bundle { rotas[], roster[], produtores[], qualidade_config[], notificacoes[], historico[], midia_refs[] },
  proximo_cursor }
```

---

## Lane de mídia (binários) 📤 — ver [`midia.md`](./midia.md)

- Binários sobem por **lane dedicada resumível**, chave `media_id`, **separada da outbox** de comandos. Comandos **referenciam `media_id`** e são **aceitos sem o binário** (referência pendente) — o resultado não espera o binário.
- Mídia **dreina oportunisticamente** (preferir wifi); **comandos têm prioridade**. Estado por upload: `pendente | enviando | disponivel | falha`. Detalhe do protocolo (URL pré-assinada, retomada) em [`midia.md`](./midia.md).

---

## DTOs de status expostos à UI (tela [`12-sync`](../../telas/12-sync.md))

> Leitura **local** do estado do envelope — não passam pela rede; descrevem o que a tela renderiza.

**`SyncStatusDTO`**

```
{ connectivity: offline | syncing | done }
```

**`OutboxStatusDTO`**

```
{ pendentes_count,
  itens[]{ tipo, count, descricao, item_status: na_fila|enviando|enviado|erro },
  erros_count }
```

- `tipo` é o rótulo amigável agrupando comandos por categoria (ex.: `"coletas de leite"`, `"controle de qualidade"`, `"trajeto da rota"`).
- **Decisão — erro/retry por item:** o `OutboxStatusDTO` modela `item_status=erro` e a tela 12 oferece **retry visível por item**; **rejeitados ficam visíveis com motivo**.

**`MediaLaneStatusDTO`**

```
{ uploads[]{ media_id, progresso, estado: pendente|enviando|disponivel|falha } }
```

- **Decisão — expor:** o `MediaLaneStatusDTO` é exibido na tela 12 (uploads `pendente|enviando|disponivel|falha`), para o usuário ver fotos/áudios/vídeos pendentes.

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

- **Erro/retry por item na UI:** ✅ resolvido — o `OutboxStatusDTO` modela `item_status=erro` e a tela 12 oferece retry visível por item; rejeitados ficam visíveis com motivo.
- **Status dedicado da lane de mídia:** ✅ resolvido — expor `MediaLaneStatusDTO` na tela 12 (uploads pendente/enviando/disponivel/falha).
- **Exposição do cursor de pull:** ✅ resolvido — o `LastSyncDTO` separa `last_pull_at`/`last_pull_cursor` de `last_sync_at` para visibilidade de leitura/pull.
- **Tamanho de lote / paginação do pull:** ✅ resolvido — dimensões definidas (teto de itens por lote no push; delta do pull paginado por cursor parcial via `proximo_cursor`); **números a calibrar** na implementação.
- **Conflito de ordenação no lote:** ✅ resolvido — **aborta o lote no primeiro rejeitado** (os subsequentes não são processados); sem política de corte por agregado. Não-processados ficam na outbox para reenvio após correção.
