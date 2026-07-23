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

## Storage como porta ✅

Diferente da mensageria (ADR-0006), **não** há stub-dev e provedor-prod atrás desta porta: MinIO é
S3-compatível, então **uma** implementação S3 (`createS3Storage`) serve dev (MinIO) e prod (S3),
diferindo só no `endpoint`. A `StoragePort` existe por **outro** motivo — **testabilidade e vedação do
SDK**: o serviço de mídia recebe a interface, então os testes injetam um fake in-memory (nunca sobem
MinIO) e o `@aws-sdk/client-s3` não vaza para a camada de serviço.

```ts
interface StoragePort {
  createUploadUrl(i: { key; contentType; expiresInSeconds }): Promise<{ url; expiresAt }>
  statObject(i: { key }): Promise<{ size; contentType } | null>  // o HEAD da reconciliação
  createDownloadUrl(i: { key; expiresInSeconds }): Promise<{ url; expiresAt }>
  deleteObject(i: { key }): Promise<void>
}
```

A API **nunca vê os bytes**: upload e download são URLs pré-assinadas usadas direto contra o storage.
A chave é **derivada** e carimba o tenant: `key = ${company_id}/${media_id}` — nenhuma leitura
cross-company adivinha o path de outra. Injetada no `buildApp` como a `MessagingPort`; `start()` monta a
S3 a partir de `config.storage` (bloco `MINIO_*`).

## Modelo (schema) ✅

`media_assets` (agregado único; a Biblioteca é o subconjunto curado — o que tem `name`):

| Coluna | Tipo | Nota |
| --- | --- | --- |
| `id` | uuid PK | `media_id` gerado pelo cliente (UUIDv7) |
| `company_id` | uuid FK | tenant |
| `type` | enum `media_type` | `photo \| audio \| video` |
| `status` | enum `media_status` | `pending \| uploading \| available \| failed` |
| `name` | text? | presente só quando curado na Biblioteca |
| `content_type`, `size` | text?, int? | nulos até a verificação do upload |
| `uploaded_at` | timestamptz? | carimbado na conclusão verificada |

Operações são **single-row** → o serviço **não** usa `db.transaction` (a PK em `id` é a trava de
idempotência; o HEAD de conclusão fica fora de qualquer transação aberta).

## Papéis (guards) ✅

Capturar evidência é ação de **campo**, então `POST /assets`, `.../uploads`, `.../completion` e ler um
asset referenciado (`GET /assets/{id}`, `.../content`) são abertos a **qualquer membro**
(`requireCompanyScope`). Navegar e curar a Biblioteca (`GET /assets` lista, `PATCH`, `DELETE`) é
**admin** (`requireRole('admin')`).

## Limites (política por tipo) ✅

Validados **no início do upload** (MIME + tamanho declarado) antes de assinar a URL; o tamanho **real** é
re-verificado pelo HEAD na conclusão (um cliente que sub-declara ainda cai em `failed`).

| Tipo | MIME | Cap |
| --- | --- | --- |
| photo | `image/jpeg`, `image/png` | 10 MB |
| audio | `audio/mp4`, `audio/mpeg` | 25 MB |
| video | `video/mp4`, `video/quicktime` | 200 MB |

Recusas: `415 unsupported media type`, `413 media too large` (problem+json).

## Seams (entram na integração, não nesta fatia) ⏳

- **`DELETE → 409 media_in_use` + `GET /assets/{id}/routes` + `used_by_routes_count`**: dependem de Rotas
  referenciar `media_id`. Hoje `DELETE` responde **204**; o guard 409 chega com a integração de Rotas,
  espelhando `localityReferencedByRoutes` do catalog.
- **Referência cruzada**: `quality/submit`, `auth/update-profile` (o campo `users.photo_media_id` **já
  existe**) e `routes/configure-quality` passam a gravar o `media_id`. O vínculo mora no comando de cada
  domínio; Mídia só fornece o acervo.
- **`duration`, `thumbnail`, `tags[]`**: exigem pipeline de extração/transcodificação — fatia futura.
- **Multipart resumível**: hoje é PUT pré-assinado único (S3/MinIO não retomam um PUT único). Retomar por
  chunk é aditivo (o `uploads` ganharia id e parts) e não muda o resto do contrato.
- **Evento/webhook do storage** para reconciliação: alternativa ao passo de conclusão verificada, adiada
  como o provedor real de mensageria (ADR-0006).
