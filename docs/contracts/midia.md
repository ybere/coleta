# Contrato vigente — Arquivos e Mídia

> Supersede [`prototype/ref/arquitetura/contratos/midia.md`](../../prototype/ref/arquitetura/contratos/midia.md),
> que fica como registro da intenção de produto. Resource-oriented por
> [ADR-0008](../adr/0008-api-rest-orientada-a-recursos.md).

## O modelo: não existe entidade "arquivo"

**Mídia não é uma entidade só.** Um binário guardado é referenciado pelo par embutido
**`(key, status)`** na própria linha que o possui — não há tabela `files` compartilhada, e nenhum
domínio referencia outro para chegar aos bytes.

- **`key`** — a chave do objeto no storage. É **cunhada pelo servidor e ARMAZENADA**, nunca derivada de
  ids de domínio. Isso é o que permite uma linha cross-company (a foto do usuário) e uma linha de tenant
  referenciarem o storage do mesmo jeito.
- **`status`** — `pending | uploading | available | failed`. **O status sempre acompanha a key**: onde
  há uma, há a outra. Declarados juntos pelo helper `fileRef(prefix)` em `apps/api/src/db/columns.ts`.

A key **nunca sai do servidor**. Toda leitura devolve uma **URL pré-assinada na hora**, com **TTL
decidido por domínio**.

### Consumidores hoje

| Consumidor | Onde mora o par | Escopo |
| --- | --- | --- |
| Foto de perfil | `users.photo_key` + `photo_status` | cross-company (identidade) |
| Logo da empresa | `companies.logo_key` + `logo_status` | tenant |
| Biblioteca de mídias | tabela `media` (`key`, `status`, `type`, `name?`, `company_id`) | tenant |
| Evidência de qualidade | (fatia futura) | tenant |

## Layout do storage

Dono-primeiro, definido em UM arquivo: `apps/api/src/storage/keys.ts`.

```
users/<user_id>/photos/<uuidv7>.<ext>
companies/<company_id>/logos/<uuidv7>.<ext>
companies/<company_id>/medias/<uuidv7>.<ext>
companies/<company_id>/evidences/<yyyy>/<mm>/<uuidv7>.<ext>
```

- **`users/` e `companies/` são as duas raízes de propriedade** do domínio — identidade é cross-company,
  todo o resto pertence a um tenant. Logo `companies/<id>/` é um **único prefixo** com tudo que a empresa
  possui: offboarding, exportação e uso por tenant viram uma operação, não uma varredura do bucket.
- **Partição por data só onde o volume exige** (evidências), limitando listagens e barateando trabalho
  por período. Note que particionar por prefixo **não** acelera escrita no S3/MinIO — isso é auto-particionado
  desde 2018; o ganho real é lifecycle, listagem limitada e operação em lote.
- **Custo aceito:** regra de lifecycle do S3 casa prefixo **literal**, então "expirar evidências com mais
  de N" não é uma regra só — exige object tags ou uma regra por tenant. Aceito porque exclusão/exportação
  de tenant tem prazo legal e varredura para isso é pior.
- **`<uuidv7>`** é gerado dentro do `mintUpload`, nunca pelos construtores de pasta — a unicidade é
  **estrutural**, não disciplinar. Seu prefixo temporal também ordena a pasta por criação.
- **`<ext>`** vem do `content_type` já validado, por um mapa único; **nunca** do nome de arquivo do
  cliente (é assim que se acaba servindo `.html` ou traversal). Tipo sem extensão mapeada **estoura** —
  significa que a allowlist de um domínio divergiu do mapa, um bug, não um erro de usuário.
- **Keys legíveis são seguras aqui** porque o bucket é privado e toda leitura é presignada: adivinhar uma
  key não dá acesso, quem autoriza é a assinatura. Publicar o bucket quebraria essa premissa.

## Núcleo de storage compartilhado

`apps/api/src/storage/` — `StoragePort` (a costura), `createS3Storage` (a única impl: MinIO em dev, S3 em
prod, só muda o endpoint) e `createStorageService`:

```ts
mintUpload({ folder, contentType }) → { key, uploadUrl, expiresAt }
presignRead(key, ttlSeconds)        → { url, expiresAt }
verifyObject(key)                   → { size, contentType } | null   // o HEAD da reconciliação
deleteObject(key)
```

A porta existe por **testabilidade e vedação do SDK**: serviços recebem a interface, os testes injetam um
fake in-memory e nunca sobem MinIO, e o `@aws-sdk/client-s3` não vaza para a camada de serviço.

**Domínios reusam o service, mas DUPLICAM as rotas.** Cada um tem sua própria política de formato e
tamanho, para que mudar a regra do avatar nunca mude silenciosamente a do logo.

| Domínio | Formatos | Cap | TTL de leitura |
| --- | --- | --- | --- |
| Foto de perfil | jpeg, png | 5 MB | 5 min |
| Logo da empresa | jpeg, png (SVG **não** — é markup executável) | 2 MB | 5 min |
| Biblioteca | foto jpeg/png · áudio m4a/mp3 · vídeo mp4/mov | 10 / 25 / 200 MB | 5 min |

## Fluxo de upload (idêntico em todos os domínios)

1. **`POST .../uploads`** `{ content_type }` → valida o formato pela política do domínio, **cunha a key**,
   grava `(key, status='uploading')` e devolve `{ upload_url, expires_at }`.
2. **`PUT {upload_url}`** — bytes direto ao storage. A API nunca os vê. A URL é presa ao `content_type`,
   então o storage recusa um PUT com Content-Type divergente.
3. **`POST .../completion`** → lê a key **da própria linha** (nunca uma vinda do cliente, então não há o
   que forjar), faz **HEAD** e promove para `available` ou `failed` (ausente, vazio ou acima do cap).
4. **Leitura** → o service presigna a URL a partir da key com o TTL do domínio.

> A alternativa — evento/webhook do storage — fica para uma fatia futura, como o provedor real de
> mensageria em relação ao stub ([ADR-0006](../adr/0006-mensageria-como-porta.md)).

## Superfície HTTP

```
POST   /v1/auth/me/photo/uploads          → { upload_url, expires_at }   (requireSession)
POST   /v1/auth/me/photo/completion       → profile                      (requireSession)
DELETE /v1/auth/me/photo                  → 204                          (requireSession)
GET    /v1/auth/me                        → profile { photo_url, photo_status }

GET    /v1/companies/current              → company { logo_url, logo_status }  (membro)
POST   /v1/companies/current/logo/uploads → { upload_url, expires_at }         (admin)
POST   /v1/companies/current/logo/completion → company                         (admin)
DELETE /v1/companies/current/logo         → 204                                (admin)

POST   /v1/media/assets                   → 201/200 (idempotente pelo id do cliente)
POST   /v1/media/assets/{id}/uploads      → { url, expires_at }
POST   /v1/media/assets/{id}/completion   → asset
PATCH  /v1/media/assets/{id}              → asset (curadoria: name)
DELETE /v1/media/assets/{id}              → 204
GET    /v1/media/assets?type=&search=&cursor=&limit=  → { items[], next_cursor }
GET    /v1/media/assets/{id}/content      → 302 presigned GET
```

`current` é o recurso endereçável da empresa porque o token já fixa exatamente uma — um id no path seria
redundante, e um segundo id ali seria um tenant que o token não autoriza. Mesmo formato de
`sessions/current`.

## Pendências conhecidas

- **Órfãos legados no bucket**: o re-upload e o `failed` agora removem o objeto na hora (nos três
  domínios — foto, logo e biblioteca), então novas keys não acumulam. Falta apenas uma **varredura** dos
  objetos que já ficaram órfãos antes dessa limpeza existir.
- **Cobertura HTTP**: `test/uploads-http.test.ts` cobre o **boundary de autorização** das três lanes
  (sessão vs company-scope vs role admin) e um round-trip de ciclo de vida que prova a limpeza pelo HTTP;
  os happy-paths exaustivos por rota seguem no nível de service.
- **UI de logo da empresa (web e app)**: o backend e o SDK estão prontos — `sdk.companies.current()`,
  `startLogoUpload`/`completeLogoUpload`/`deleteLogo` e a conveniência `uploadLogo(blob, ct)` — mas
  **nenhuma tela consome `logo_url`/`logo_status` nem dispara o upload**. Falta a UI (admin-only) em
  `apps/web` e `apps/mobile`, análoga à de foto de perfil (`features/profile` / `app/profile.tsx`),
  reusando `Avatar` e o mesmo fluxo `uploads → PUT → completion`.
- **UI da biblioteca de mídias**: `sdk.media.*` está pronto, mas a tela de listagem/curadoria/upload da
  Biblioteca fica para depois.
- **Busca de bytes de `GET /assets/:id/content` no cliente**: o 302 exige o header de auth, então um
  `<img src>` simples não serve — precisa de estratégia própria quando a biblioteca ganhar UI.
- **Biblioteca**: `used_by_routes_count` e o `DELETE → 409 media_in_use` dependem de Rotas referenciar
  mídia; `duration`/`thumbnail`/`tags` dependem de pipeline de processamento.
- **Multipart resumível** — hoje é PUT pré-assinado único; retomar por chunk é aditivo.
