# Contrato — Domínio Notificações (feed por destinatário + estado de leitura)

> Casos de uso (comandos de escrita) e consultas (leitura) do feed de avisos por usuário. Comandos: `POST /v1/notifications/<action>` (online) ou no lote do `POST /v1/sync/push` (offline); consultas: `GET /v1/notifications/<action>` (online) ou pull unificado (motorista). Ver fundamentos em [`../dominios.md`](../dominios.md) e convenções em [`00-indice.md`](./00-indice.md).
>
> Convenções (decididas — ver "Regras transversais" e princípio 7 em `dominios.md`): `company`, papéis e **destinatário** vêm do **token** (nunca do payload); **identidade + idempotência por um único UUIDv7 do cliente** (o `id` do write); ids são **opacos** ao usuário.

---

## Modelo (decisão fechada)

Itens **persistidos** com estado de leitura (lido/não-lido) **por destinatário** (papel/usuário na company), **gerados por eventos de outros domínios** (conflito detectado, avulsa pendente, convite aceito, rota reaberta, coleta enviada). Cada item **referencia o item de origem** para navegação (deep-link), mas detém **só** o estado de leitura/entrega — **não** o estado de negócio (que vive no domínio de origem). Badges somam os não-lidos. MVP é **pull**; a lógica é abstraída para virar **push** (via [Mensageria](./mensageria.md)) sem retrabalho.

---

## Agregado
- **Notificação** — `aggregate_id = notification_id` (UUIDv7, materializada pelo servidor por destinatário a partir do evento de origem). O estado mutável é apenas `read` (e, futuramente, `delivered`).
- A **identidade do destinatário** vem do token; não há item "global" — o fan-out já produziu um item por destinatário.

---

## Comandos (escrita)

> Campos comuns: `id` (UUIDv7 do cliente = **identidade do write + chave de idempotência**), `type`, `occurred_at` (cliente). `destinatário`/`company` **não** vão no payload — carimbados pelo servidor a partir do token.

### `notifications/mark-read` · POST /v1/notifications/mark-read · papel-de-ação: destinatário (ambos papéis) · online/📴
- **Payload:** `id`, `notification_id`.
- **Efeito:** marca a notificação do destinatário como **lida**. Disparado **automaticamente** ao **tocar/abrir** o item (ao navegar para o destino/deep-link); não há ação manual de "marcar como lido" por item. O `mark-all-read` permanece como ação **explícita**.
- **Idempotência:** o próprio `id` (= `id` do write); reaplicar sobre item já lido = no-op (`duplicate`). Marcar uma `notification_id` de outro destinatário = `rejected`.

### `notifications/mark-all-read` · POST /v1/notifications/mark-all-read · papel-de-ação: destinatário (ambos papéis) · online/📴
- **Payload:** `id`.
- **Efeito:** marca **todos** os itens do destinatário como lidos. Zera o badge.
- **Idempotência:** o próprio `id`; varredura idempotente (itens já lidos permanecem lidos).

---

## Consultas / projeções (leitura)

> Projeções por destinatário. O contador **deriva** do feed.

### `notifications/feed` · GET /v1/notifications/feed · destinatário · 🔁
- **Telas:** 17-avisos (lista principal); o **badge** deriva daqui.
- **Parâmetros:** `cursor?`, `limit?` (cursor keyset — envelope `{ items[], next_cursor }`, convenção 6); **agrupamento por dia** derivado de `created_at` (calculado na consulta/cliente).
- **DTO (por item):**
  ```
  {
    notification_id,
    category: conflict | loose_entry | invite_accepted | route_reopened | collection_submitted,
    title,
    description,
    created_at,                // timestamp absoluto — tempo relativo é calculado no cliente
    read: bool,
    target { screen, params }, // deep-link p/ a tela de resolução
    origin { event_id }        // referência ao item de origem (outro domínio)
  }
  ```
- **Deep-link por categoria** (`target.screen`): `conflict → 26`, `loose_entry → 27`, `invite_accepted → 18`, `route_reopened → 11`, `collection_submitted → 11`.

### `notifications/unread-count` · GET /v1/notifications/unread-count · destinatário · 🔁
- **Componentes:** badge em 03-inicio, 14-conta e na **sidebar web** (pendências).
- **DTO:** `{ total }`.
- **Derivação:** pode ser obtido como `count(read = false)` sobre o mesmo conjunto do feed. Documentado como **agrupável** ao `feed` (mesmo endpoint/projeção leve) — o badge não exige uma chamada pesada separada.

---

## Nota — origem dos itens

As notificações são **geradas por eventos de outros domínios**; as **telas de origem** (26-conflitos, 27-avulsa, 18-usuarios, 11-historico) é onde a **resolução** acontece. Este domínio **só materializa** itens por destinatário com estado de leitura — não detém estado de negócio. **Push nativo** (APNs/FCM, via Mensageria) leva ao **mesmo destino** por deep-link; **não** substitui a lista do feed.

### Fan-out por categoria (mapa fechado)

Cada evento de origem materializa **um item por destinatário** segundo o mapa abaixo (papéis/usuários na company):

| Evento de origem | Categoria | Destinatários |
| --- | --- | --- |
| Conflito detectado | `conflict` | **admins** da company |
| Avulsa pendente | `loose_entry` | **admins** da company |
| Convite aceito | `invite_accepted` | **admins** da company |
| Rota reaberta | `route_reopened` | **motorista** da rota |
| Coleta enviada | `collection_submitted` | **admins** da company |

---

## Estado vazio / erro

A tela real (17-avisos) precisa de **estado vazio** ("nenhum aviso") e de tratamento de erro de carga. O protótipo **não** os tem. Documentado como ⚠.

---

## Pendências / a grilar
- **Retenção do feed** ✅ resolvido: **sem janela de expurgo fixa por ora**. A tabela é **particionada por data (mensal)** pelo `created_at`, o que **habilita delete/expurgo depois** (drop de partição) sem decidir o prazo agora. (paginação já resolvida — cursor keyset, convenção 6).
- **Marcar-lido automático ao abrir × explícito** ✅ resolvido: **automático ao abrir/navegar** — tocar o item dispara `notifications/mark-read` automaticamente ao navegar para o destino; `mark-all-read` permanece como ação explícita.
- **Filtros por categoria** no feed ✅ resolvido: **sem filtro agora** — feed único agrupado por dia, categoria visível só por ícone; filtro por categoria fica como futuro.
- **Fan-out** ✅ resolvido: mapa fechado por categoria definido em "Fan-out por categoria (mapa fechado)" na seção "Nota — origem dos itens".
- **Entrega/push:** ⚠ ver [`mensageria.md`](./mensageria.md) (modelagem de entrega/push).
