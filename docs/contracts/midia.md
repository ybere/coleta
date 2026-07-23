# Contrato vigente — Domínio Mídia

> Domínio **transversal**: mídia não pertence a uma tela; é referenciada por vários
> domínios (Qualidade, Rotas, Perfil) via `media_id`. Resource-oriented por
> [ADR-0008](../adr/0008-api-rest-orientada-a-recursos.md). Supersede
> [`prototype/ref/arquitetura/contratos/midia.md`](../../prototype/ref/arquitetura/contratos/midia.md),
> que fica como registro da intenção de produto.
>
> **Documento vivo** — construído numa sessão de grelha; seções marcadas `⏳` ainda
> estão em discussão.

## Convenções herdadas

- `company` e papéis vêm do **token**, nunca do payload.
- O cliente gera `media_id` (**UUIDv7**) na captura e **é** o id do recurso
  (criação idempotente: re-`POST` do mesmo id → 200 com o recurso existente).
- Ids são opacos ao usuário. A única exceção de id-no-path é o fetch de binário
  (`GET /v1/media/assets/{id}/content`), porque é binário — coerente com ADR-0008.

## Superfície HTTP (resource-oriented) ✅

O agregado é a coleção plural **`/v1/media/assets`**.

| Operação | Endpoint | Notas |
| --- | --- | --- |
| Criar/registrar ativo | `POST /v1/media/assets` | cliente gera `media_id`; 201, ou 200 se já existe |
| Editar rótulo | `PATCH /v1/media/assets/{id}` `{ name }` | não versiona; idempotente por valor |
| Remover ativo | `DELETE /v1/media/assets/{id}` | 204; ou **409 `media_in_use`** (problem+json) com as rotas no corpo |
| Iniciar upload de bytes | `POST /v1/media/assets/{id}/uploads` | retorna `{ presigned_url, expires_at }` |
| Subir bytes | `PUT {presigned_url}` | direto ao storage, fora da API |
| Listar biblioteca | `GET /v1/media/assets?type=&search=&cursor=&limit=` | envelope `{ items[], next_cursor }` (keyset) |
| Rotas que usam o ativo | `GET /v1/media/assets/{id}/routes` | lista lazy; contador eager na listagem |
| Servir binário | `GET /v1/media/assets/{id}/content` | serve/redireciona para URL temporária |

A recusa de `DELETE` é um **409 `application/problem+json`** (`media_in_use`),
não um `{ rejected }` em 200 — mesmo tratamento que `locality has active
producers` no ADR-0008.

## Modelo de upload e reconciliação ✅

Upload **desacoplado do comando** (preserva offline-first):

1. O app gera `media_id` na captura e **já referencia esse id no comando de
   negócio** (`quality/submit`, `auth/update-profile`, `routes/configure-quality`),
   que sincroniza pela outbox **mesmo antes do byte subir**.
2. Os **bytes** sobem por **lane própria**, direto ao storage via URL pré-assinada,
   quando há sinal. Comandos têm prioridade; a mídia dreina oportunisticamente.
3. Estado do ativo: `pending | uploading | available | failed`. O comando **não
   espera** o upload; a UI mostra o estado da mídia separado do resultado do comando.

**Reconciliação — cliente confirma + servidor verifica (decisão fechada ✅):**
o `PUT` vai direto ao storage, então a API nunca vê os bytes. Depois do `PUT`,
o cliente **confirma** a conclusão (`POST /v1/media/assets/{id}/uploads/{uploadId}/completion`),
e a API faz um **`HEAD` no objeto** para confirmar existência/tamanho antes de
promover para `available`. Sem confirmação verificada, o ativo não vira `available`
— um cliente não consegue mentir o estado.

> O caminho alternativo — **evento/webhook do storage** — fica para uma fatia
> futura, exatamente como o provedor real de mensageria em relação ao stub
> ([ADR-0006](../adr/0006-mensageria-como-porta.md)): traz webhook público, fila e
> assinatura de evento, peso que só se justifica quando não der mais para confiar
> no passo de confirmação verificada.

<!-- Próximas seções (storage-como-porta, schema, referência cruzada,
     serving/scope, limites, GC) são preenchidas conforme a grelha avança. -->
