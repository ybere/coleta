# Contrato — Domínio Mídia (transversal: fotos / áudios / vídeos)

> Domínio **transversal**: mídia não pertence a uma tela; é referenciada por vários domínios (Qualidade, Rotas, Perfil) via `media_id`. A **Biblioteca** (tela 28) é o subconjunto **curado e reutilizável** desse acervo (hoje, na prática, vídeos instrutivos). Ver fundamentos em [`../dominios.md`](../dominios.md); convenções de transporte e marcadores em [`00-indice.md`](./00-indice.md). A lane física aparece também em [`sync.md`](./sync.md).
>
> Convenções (decididas — ver `00-indice.md` e princípio 7 em `dominios.md`): `company` e papéis vêm do **token** (nunca do payload); o cliente gera `media_id` (**UUIDv7**) na captura; ids são **opacos** ao usuário (evitar expô-los em URLs — preferir contexto/slug).

---

## Modelo (decisão fechada — upload desacoplado do comando)

1. O app gera `media_id` (UUIDv7) **na captura** e **já referencia esse id no comando de negócio** (ex.: `quality/submit`, `auth/update-profile`, `routes/configure-quality`), que sincroniza normalmente pela **outbox** — **mesmo antes do byte subir**.
2. Os **bytes** sobem por **lane própria** (resumível / chunked), **direto ao storage** via **URL pré-assinada**, **quando há sinal**. O servidor **concilia por `media_id`**.
3. Estado da mídia: `pendente | enviando | disponivel | falha`. O comando **não espera o upload** (preserva offline-first); a UI mostra o estado da mídia separado do resultado do comando.
4. Lane separada da outbox de comandos: **comandos têm prioridade**; a mídia **dreina oportunisticamente** (preferir wi-fi). 📤📴

---

## Lane de mídia (endpoints físicos)

> Únicos endpoints "por recurso" da arquitetura — binários ficam **fora** da outbox de comandos. Ver [`00-indice.md`](./00-indice.md) (superfície HTTP) e [`sync.md`](./sync.md).

- **`POST /v1/media/uploads`** — inicia/registra um upload.
  - Payload: `{ media_id, tipo: foto|audio|video, nome?, formato?, tamanho? }`.
  - Retorna: `{ url_pre_assinada, expira_em }`.
- **`PUT {url_pre_assinada}`** — sobe os bytes (resumível / chunked) **direto ao storage**.
- **`GET /v1/media/{media_id}`** — serve/baixa o binário (ou retorna URL temporária). Única exceção de id no path da arquitetura — é binário.

---

## Comandos (escrita) — gestão da Biblioteca (admin)

> Campos comuns: `id` (UUIDv7 do cliente = identidade do write + idempotência), `type` (= `<domain>/<action>`, ex.: `media/upload-video`), `occurred_at`, `aggregate_id`. `company`/`autor`/`origem` **não** vão no payload — carimbados pelo servidor. Estes comandos são **online** (Central web → cada um tem seu endpoint REST `POST /v1/media/<action>`); o binário trafega pela **lane de mídia**.

### `media/upload-video` · POST /v1/media/upload-video · papel-de-ação: admin · 🌐 · 📤
- **Payload:** `{ media_id, nome (obrigatório), arquivo via lane }`.
- **Metadados derivados** (pelo servidor/storage, não enviados): `formato`, `tamanho`, `duracao`, `enviado_em`.
- **Efeito:** adiciona o vídeo ao acervo curado; fica **disponível para todas as rotas**. Estado evolui `pendente → enviando → disponivel` (ou `falha`) conforme a lane.

### `media/rename` · POST /v1/media/rename · papel-de-ação: admin · 🌐
- **Payload:** `{ id, media_id, nome }`.
- **Efeito:** atualiza o rótulo na biblioteca. **Idempotente por valor** (reenviar o mesmo `nome` = no-op).

### `media/remove` · POST /v1/media/remove · papel-de-ação: admin · 🌐 · ⚠
- **Payload:** `{ id, media_id }`.
- **Efeito:** remove o item do acervo curado.
- ⚠ **Em aberto:** se houver **rotas usando** o vídeo, comportamento a definir — **bloquear** (rejeitar com a lista de rotas) **vs. cascata** (desvincular nas rotas). Relacionar com `media/used-by-routes` (a checagem usa a mesma projeção).

---

## Consultas (leitura)

### `media/library` · GET /v1/media/library · papel-de-ação: admin · 🔁
- **Telas:** 28 (biblioteca); e **pickers de vídeo** em 25 (rota-editar) e 07.
- **Parâmetros:** `tipo` (hoje `video`), `busca` (por nome).
- **DTO (item):** `{ media_id, nome, duracao, formato, tamanho, enviado_em, miniatura?, tags[], rotas_que_usam_count }`.
- **Agregado:** `{ total }`.

### `media/used-by-routes` · GET /v1/media/used-by-routes · papel-de-ação: admin · ⚠
- **Origem na UI:** kebab "Ver rotas que usam".
- **Parâmetros:** `media_id`.
- **DTO:** `{ rotas[]{ rota_id, nome, teste? } }` — ⚠ campos exatos **não detalhados** na tela.
- **Opção de agrupamento (documentada):** em vez de endpoint separado, pode ser **campo expandido** — `rotas_que_usam_count` já vem **eager** na lista (acima) e a **lista completa** é resolvida **lazy** (sob demanda, ao abrir o detalhe/kebab). Decisão eager-vs-lazy fica nas Pendências.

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

- **Remover vídeo em uso:** `bloquear` (rejeitar com lista de rotas) **vs. cascata** (desvincular). Decidir junto com `media/remove` / `media/used-by-routes`.
- **`rotas_que_usam` eager vs. lazy:** contador eager na lista + lista completa lazy, **ou** endpoint dedicado `media/used-by-routes`.
- **Tipos além de vídeo na biblioteca:** áudio/foto **curados** entram no acervo reutilizável, ou a biblioteca é só vídeo?
- **URL pré-assinada:** política de **retomada** (resumir chunk interrompido) e **expiração** (`expira_em` → re-`POST /v1/media/uploads` quando vencer?).
- **Limites:** tamanho máximo, formatos aceitos por `tipo`, e tratamento de `falha` (re-tentativa automática vs. manual).
