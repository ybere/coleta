# Contrato — Domínio Mídia (transversal: fotos / áudios / vídeos)

> ⚠️ **ATUALIZADO — este documento foi superado.** A forma de superfície descrita
> aqui é RPC-sobre-HTTP, anterior ao [ADR-0008](../../../../docs/adr/0008-api-rest-orientada-a-recursos.md).
> O contrato **vigente**, resource-oriented, vive em
> [`docs/contracts/midia.md`](../../../../docs/contracts/midia.md). Este arquivo
> permanece apenas como registro da **intenção de produto** original.

> Domínio **transversal**: mídia não pertence a uma tela; é referenciada por vários domínios (Qualidade, Rotas, Perfil) via `media_id`. A **Biblioteca** (tela 28) é o subconjunto **curado e reutilizável** desse acervo — **ativos de mídia (vídeo/foto/áudio)** curados. Ver fundamentos em [`../dominios.md`](../dominios.md); convenções de transporte e marcadores em [`00-indice.md`](./00-indice.md). A lane física aparece também em [`sync.md`](./sync.md).
>
> Convenções (decididas — ver `00-indice.md` e princípio 7 em `dominios.md`): `company` e papéis vêm do **token** (nunca do payload); o cliente gera `media_id` (**UUIDv7**) na captura; ids são **opacos** ao usuário e ficam **fora do path** (vão em query/body) — endereçamento por **UUIDv7 interno**, sem slug (convenção 1 do índice). Exceção: `GET /v1/media/{media_id}` (fetch de binário).

---

## Modelo (decisão fechada — upload desacoplado do comando)

1. O app gera `media_id` (UUIDv7) **na captura** e **já referencia esse id no comando de negócio** (ex.: `quality/submit`, `auth/update-profile`, `routes/configure-quality`), que sincroniza normalmente pela **outbox** — **mesmo antes do byte subir**.
2. Os **bytes** sobem por **lane própria** (resumível / chunked), **direto ao storage** via **URL pré-assinada**, **quando há sinal**. O servidor **concilia por `media_id`**.
3. Estado da mídia: `pending | uploading | available | failed`. O comando **não espera o upload** (preserva offline-first); a UI mostra o estado da mídia separado do resultado do comando.
4. Lane separada da outbox de comandos: **comandos têm prioridade**; a mídia **dreina oportunisticamente** (preferir wi-fi). 📤📴

---

## Lane de mídia (endpoints físicos)

> Únicos endpoints "por recurso" da arquitetura — binários ficam **fora** da outbox de comandos. Ver [`00-indice.md`](./00-indice.md) (superfície HTTP) e [`sync.md`](./sync.md).

- **`POST /v1/media/uploads`** — inicia/registra um upload.
  - Payload: `{ media_id, type: photo|audio|video, name?, format?, size? }`.
  - Retorna: `{ presigned_url, expires_at }`.
- **`PUT {presigned_url}`** — sobe os bytes (**resumível / chunked**) **direto ao storage**.
- **`GET /v1/media/{media_id}`** — serve/baixa o binário (ou retorna URL temporária). Única exceção de id no path da arquitetura — é binário.

> **Upload resumível + re-emitir ao expirar (decisão fechada ✅):** o upload é em **chunks resumível**; a `presigned_url` tem **expiração** (`expires_at`, ~1h). Se a URL **expirar antes de concluir**, o cliente faz **novo `POST /v1/media/uploads`** (mesmo `media_id`) e **retoma do último chunk confirmado** — não recomeça do zero.

---

## Comandos (escrita) — gestão da Biblioteca (admin)

> Campos comuns: `id` (UUIDv7 do cliente = identidade do write + idempotência), `type` (= `<domain>/<action>`, ex.: `media/upload-asset`), `occurred_at`, `aggregate_id`. `company`/`author`/`origin` **não** vão no payload — carimbados pelo servidor. Estes comandos são **online** (Central web → cada um tem seu endpoint REST `POST /v1/media/<action>`); o binário trafega pela **lane de mídia**.

### `media/upload-asset` · POST /v1/media/upload-asset · papel-de-ação: admin · 🌐 · 📤
- **Payload:** `{ media_id, type: video|photo|audio, name (obrigatório), file via lane }`.
- **Metadados derivados** (pelo servidor/storage, não enviados): `format`, `size`, `duration`, `uploaded_at`.
- **Efeito:** adiciona o ativo de mídia (vídeo/foto/áudio) ao acervo curado; fica **disponível para todas as rotas**. Estado evolui `pending → uploading → available` (ou `failed`) conforme a lane.

### `media/rename` · POST /v1/media/rename · papel-de-ação: admin · 🌐
- **Payload:** `{ id, media_id, name }`.
- **Efeito:** atualiza o rótulo na biblioteca. **Idempotente por valor** (reenviar o mesmo `name` = no-op).

### `media/remove` · POST /v1/media/remove · papel-de-ação: admin · 🌐
- **Payload:** `{ id, media_id }`.
- **Efeito:** remove o item do acervo curado.
- ✅ **Resolvido — bloquear com lista:** se houver **rotas usando** o ativo, o comando **rejeita** e devolve a lista de rotas (`{ rejected: true, routes[] }`). O admin **desvincula nas rotas** antes de remover. A checagem usa a mesma projeção de `media/used-by-routes`.

---

## Consultas (leitura)

### `media/library` · GET /v1/media/library · papel-de-ação: admin · 🔁
- **Telas:** 28 (biblioteca); e **pickers de vídeo** em 25 (rota-editar) e 07.
- **Parâmetros:** `type` (`video | photo | audio`), `search` (por nome), `cursor?`, `limit?`.
- **DTO:** envelope **`{ items[], next_cursor }`** (cursor keyset — **convenção 6**). Item: `{ media_id, name, duration, format, size, uploaded_at, thumbnail?, tags[], used_by_routes_count }`. `next_cursor` ausente/nulo = fim. **Sem `total`** (segue a convenção 6 — não há contagem total no envelope).

### `media/used-by-routes` · GET /v1/media/used-by-routes · papel-de-ação: admin · ⚠
- **Origem na UI:** kebab "Ver rotas que usam".
- **Parâmetros:** `media_id`.
- **DTO:** `{ routes[]{ route_id, name, test? } }` — ⚠ campos exatos **não detalhados** na tela.
- ✅ **Resolvido — contador eager + lista lazy:** `used_by_routes_count` vem **eager** na lista de `media/library` (acima) e a **lista completa** é resolvida **lazy** por este endpoint, sob demanda, ao abrir o kebab/detalhe. Mantêm-se **os dois**.

---

## Vínculo a teste de qualidade (não é comando de Mídia)

> **Não** existe `midia.vincularATeste`. Vincular um vídeo a um teste **ocorre ao salvar a rota**: `routes/configure-quality` referencia o `media_id` escolhido. O **modo seleção** da biblioteca (`?pick=<teste>&return=`) é **navegação** que devolve o `media_id` à tela 25 — Mídia só fornece o acervo; o vínculo vive em Rotas.

---

## Outros usos de mídia (referência por `media_id`)

> Todos sobem pela **mesma lane** e seguem o modelo de upload desacoplado acima; o vínculo mora no comando de cada domínio.

- **Evidência de qualidade do motorista:** `quality/submit` referencia `media_id`. 📴 📤
- **Foto de perfil (tela 15):** `auth/update-profile` referencia `media_id`. 📤
- **Vídeo instrutivo na config da rota:** `routes/configure-quality` referencia `media_id` (ver acima).

---

## Pendências / a grilar ⚠

- **Remover vídeo em uso:** ✅ resolvido — **bloquear com lista**. `media/remove` rejeita se houver rotas usando, devolvendo `{ rejected, routes[] }`; o admin desvincula nas rotas antes de remover (ver `media/remove` / `media/used-by-routes`).
- **`used_by_routes` eager vs. lazy:** ✅ resolvido — **mantêm-se os dois**: contador `used_by_routes_count` **eager** em `media/library` + lista completa **lazy** via `media/used-by-routes`.
- **Tipos além de vídeo na biblioteca:** ✅ resolvido — a biblioteca aceita **vídeo, foto e áudio curados** (`media/upload-asset` com `type: video|photo|audio`).
- **URL pré-assinada:** ✅ resolvido — upload **resumível** (retoma do último chunk confirmado) + **re-emitir ao expirar** (`expires_at` ~1h → novo `POST /v1/media/uploads`).
- **Limites:** ✅ resolvido — **defaults sugeridos (calibrar na implementação):** vídeo ≤ ~200MB (mp4/quicktime), foto ≤ ~10MB (jpeg/png), áudio ≤ ~25MB (m4a/mp3); `failed` → **re-tentativa automática com backoff** + **retry manual visível**.
- **Paginação de `media/library`:** ✅ resolvido — **cursor keyset** (envelope `{ items[], next_cursor }`, params `cursor?`/`limit?`, filtros `type`/`search`). **`total` removido** (convenção 6 — sem contagem total no envelope).
