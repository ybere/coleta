# Contrato — Domínio Catálogo (Produtores & Localidades)

> Casos de uso (comandos de escrita) e consultas (leitura) do cadastro de **produtores** e **localidades**. Comandos: `POST /v1/catalog/<action>` (online) ou no lote do `POST /v1/sync/push` (offline); consultas: `GET /v1/catalog/<action>` (online) ou pull unificado (motorista). Ver fundamentos em [`../dominios.md`](../dominios.md) e convenções/legenda em [`00-indice.md`](./00-indice.md).
>
> Convenções (decididas): `company` e papéis vêm do **token** (nunca do payload); **identidade + idempotência por um único UUIDv7 do cliente** (`id` = id da entidade/evento que o write cria — sem `command_id` à parte); ids são **opacos** ao usuário. Origem/autor carimbados pelo servidor pelo papel-de-ação.

---

## Modelo — versionamento de composição (#26)

Produtor pertence a **1 localidade**; localidade tem **1..N** produtores. A **versão da localidade** guarda os **IDs dos membros** (sua composição). Comandos são **separados por efeito**: **COMPOR** (add/remover membro) gera **NOVA VERSÃO** da localidade; **DESCREVER** (nome/telefone/coordenadas/endereço) **NÃO versiona** (só auditoria). **Decisão fechada:** o flag `ativo` do produtor **TAMBÉM versiona** — des/ativar entra/sai da composição efetiva → nova versão. Mover produtor = remover de A (nova versão A) + adicionar em B (nova versão B). A **UI nunca expõe "versão"** — só o efeito ("entra automaticamente nas rotas da localidade"; toast "vinculado / removido / salvo"). **F12:** só produtores **ATIVOS** entram automaticamente nas rotas da localidade.

---

## Comandos (escrita)

> Campos comuns: `id` (UUIDv7 do cliente = **identidade do write + idempotência**), `type`, `occurred_at`. `company`/`autor`/`origem` **não** vão no payload — carimbados pelo servidor. Cada comando abaixo marca seu efeito de versionamento. A UI das telas 22/23 tem um único botão **"Salvar"**, mas o **front diffa** e dispara só os comandos cujo efeito mudou — o backend **não mistura efeitos** num só comando (preserva a auditoria versiona / não-versiona).

### `catalog/create-producer` · POST /v1/catalog/create-producer · papel-de-ação: admin · 🌐 — **VERSIONA** (localidade-destino)
- **Payload:** `{ id, nome (obrig), localidade_id (obrig — todo produtor tem 1 localidade), telefone?, ativo (default true) }`.
- **Efeito:** cria o produtor **e COMPÕE** a localidade-destino (adiciona à composição) → **nova versão** da localidade. A UI não diz "versão"; toast "vinculado".
- **Validação:** `nome` obrigatório; `localidade_id` obrigatório (sem produtor órfão).

### `catalog/describe-producer` · POST /v1/catalog/describe-producer · papel-de-ação: admin · 🌐 — **NÃO VERSIONA**
- **Payload:** `{ id (= produtor_id), nome?, telefone? }`.
- **Efeito:** atualiza atributos descritivos. **Só auditoria** — não toca a composição de nenhuma localidade.
- **Validação:** se `nome` enviado, não pode ser vazio.

### `catalog/move-producer` · POST /v1/catalog/move-producer · papel-de-ação: admin · 🌐 — **VERSIONA (A e B)**
- **Payload:** `{ id, produtor_id, para_localidade_id }`. O backend **deriva a localidade de origem** (A) do estado atual.
- **Efeito:** remove de A (**nova versão A**) + adiciona em B (**nova versão B**). Operação atômica.
- **Validação:** `para_localidade_id` diferente da origem; localidade-destino existente.

### `catalog/set-producer-active` · POST /v1/catalog/set-producer-active · papel-de-ação: admin · 🌐 — **VERSIONA**
- **Payload:** `{ id, produtor_id, ativo: bool }`.
- **Efeito:** toggle que **entra/sai da composição efetiva** da localidade → **nova versão** (decisão fechada). F12: só ativos entram automaticamente nas rotas. Soft delete: **desativar é a alternativa à exclusão**.

### `catalog/create-locality` · POST /v1/catalog/create-locality · papel-de-ação: admin · 🌐 — **gênese (v1)**
- **Payload:** `{ id, nome (obrig), endereco?, lat?, lng? }`.
- **Efeito:** cria a localidade na versão inicial (v1, composição vazia).
- **Validação:** `nome` obrigatório. Coordenadas opcionais (capturadas no mapa).

### `catalog/describe-locality` · POST /v1/catalog/describe-locality · papel-de-ação: admin · 🌐 — **NÃO VERSIONA**
- **Payload:** `{ id (= localidade_id), nome?, endereco?, lat?, lng? }`.
- **Efeito:** atualiza atributos descritivos. **Só auditoria** — não toca a composição. **Coordenadas nunca são exibidas** (UI só mostra o estado "Localização definida no mapa").
- **Validação:** se `nome` enviado, não pode ser vazio.

### `catalog/compose-locality` · POST /v1/catalog/compose-locality · papel-de-ação: admin · 🌐 — **VERSIONA**
- **Payload:** `{ id, localidade_id, produtor_id, operacao: adicionar | remover }`.
- **Efeito:** vincula/desvincula membro → **nova versão** da localidade.
- **Validação / ⚠:** como produtor pertence a **1 localidade** (Q4), `adicionar` a B equivale a **mover** (remover de A) — **preferir reusar `catalog/move-producer`**. `remover` **não pode deixar o produtor órfão** (regra a grilar — ver Pendências).

---

## Consultas (leitura)

> Projeções de leitura admin (online). Várias servem múltiplos componentes/telas (marcado).

### `catalog/producers` · GET /v1/catalog/producers · papel-de-ação: admin · 🔁
- **Parâmetros:** `busca` (casa **nome OU localidade** no mesmo parâmetro), `localidade_id?`, `ativo?`, `nao_vinculado?` (para picker).
- **DTO item:** `{ produtor_id, nome, localidade { id, nome }, ativo }`.
- **Agregado:** `total_ativos`.
- **Telas:** 21 (lista + contador); 23 (picker de vínculo); 27 (picker de avulsa).

### `catalog/producer` · GET /v1/catalog/producer · papel-de-ação: admin
- **DTO:** `{ produtor_id, nome, localidade_id, localidade_nome, telefone?, ativo }`.
- **Telas:** 22 (edição).

### `catalog/localities` · GET /v1/catalog/localities · papel-de-ação: admin · 🔁
- **Parâmetros:** `incluir_contagem?`.
- **DTO item:** `{ localidade_id, nome, qtd_produtores? (quando incluir_contagem) }`.
- **Agregado:** `total`.
- **Telas:** 22 (select enxuto, sem contagem); 23 (com contagem).

### `catalog/locality` · GET /v1/catalog/locality · papel-de-ação: admin
- **DTO:** `{ localidade_id, nome, endereco?, lat?, lng?, produtores_vinculados[] { produtor_id, nome } }`.
- **Telas:** 23 (edição). Coordenadas chegam mas a UI só indica "Localização definida no mapa".

---

## Validações canônicas
- **`nome` obrigatório** — produtor e localidade.
- **`localidade_id` obrigatório** no `catalog/create-producer` — sem produtor órfão.
- **Soft delete** — sem exclusão; **desativar** (`catalog/set-producer-active`) é a alternativa.
- "Rotas que usam uma localidade" **não existe** nestas telas — não inventar.

---

## Resumo — Comando · Versiona? · Efeito

| Comando | Versiona? | Efeito |
|---|---|---|
| `catalog/create-producer` | ✅ (destino) | Cria produtor + compõe a localidade-destino |
| `catalog/describe-producer` | ❌ | Atualiza nome/telefone (só auditoria) |
| `catalog/move-producer` | ✅ (A e B) | Remove de A + adiciona em B |
| `catalog/set-producer-active` | ✅ | Toggle entra/sai da composição efetiva |
| `catalog/create-locality` | gênese (v1) | Cria localidade (composição vazia) |
| `catalog/describe-locality` | ❌ | Atualiza nome/endereço/coordenadas (só auditoria) |
| `catalog/compose-locality` | ✅ | Adiciona/remove membro da localidade |

---

## Pendências / a grilar
- **Desvincular sem deixar órfão:** `catalog/compose-locality` com `operacao: remover` — como tratar o produtor que ficaria sem localidade? (bloquear? exigir destino → vira `catalog/move-producer`?).
- **`catalog/compose-locality` vs `catalog/move-producer`:** dado que produtor pertence a 1 localidade (Q4), `adicionar` é semanticamente um *move*. Manter os dois comandos ou colapsar `catalog/compose-locality`/`adicionar` em `catalog/move-producer`?
- **Soft delete de localidade:** existe UI para desativar/arquivar localidade? (hoje só produtor tem `ativo`).
- **Filtros da lista:** confirmar superfície de `localidade_id` e `ativo` em `listarProdutores` (UI da tela 21 expõe ambos?).
