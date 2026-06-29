# Contratos de API — Índice & Convenções

> Contratos extraídos das **31 telas** do protótipo (app motorista + Central web), orientados a **casos de uso** (não CRUD). Base de domínio: [`../dominios.md`](../dominios.md). Cada domínio tem seu arquivo; leituras que cruzam domínios ficam em [`composicoes.md`](./composicoes.md); o transporte offline em [`sync.md`](./sync.md).
>
> Estes contratos descrevem **comandos** (escrita) e **consultas** (leitura) no nível de caso de uso. A superfície HTTP é **RESTful**: cada caso de uso tem seu endpoint `/v1/<domain>/<action>`. Uma consulta nomeada pode servir vários componentes/telas (🔁) — o reuso é da projeção, não de um endpoint genérico.

---

## Superfície HTTP — RESTful (`/v1/<domain>/<action>`)

A arquitetura é **REST por caso de uso**: comandos e consultas são endpoints próprios sob `/v1/`, com a **ação no path**. Comandos = `POST`, consultas = `GET`. O `<action>` é uma palavra em **inglês**, **kebab-case** (ex.: `record-liters`, `compose-localities`).

| Plano | Forma | Quem usa | Carrega |
|---|---|---|---|
| **Comando (online)** | `POST /v1/<domain>/<action>` | Admin/web online | **um comando** por chamada (corpo = payload). Ex.: `POST /v1/collection/record-liters`. |
| **Consulta (online)** | `GET /v1/<domain>/<action>?…` | Admin/web online | uma projeção (params na query string). Ex.: `GET /v1/collection/pending-counts`. |
| **Push da outbox** | `POST /v1/sync/push` | Motorista (offline-first) | **lote ordenado** de comandos tipados (cada um com `type = <domain>/<action>` + payload). Corpo de cada comando **idêntico** ao do `POST` REST equivalente. Ver [`sync.md`](./sync.md). |
| **Pull unificado** | `GET /v1/sync/pull?cursor=` | Motorista | snapshot/delta do conjunto de trabalho (várias projeções numa chamada). |
| **Lane de mídia** | `POST /v1/media/uploads` · `PUT {url-pré-assinada}` · `GET /v1/media/{media_id}` | Todos | binários, fora da outbox. Ver [`midia.md`](./midia.md). |
| **Auth (pré-token)** | `POST /v1/auth/request-otp` · `POST /v1/auth/confirm-otp` · `POST /v1/auth/issue-access-token` · `POST /v1/auth/end-session` | Todos | fluxo de sessão/token. Ver [`autenticacao.md`](./autenticacao.md). |

**REST × lote offline (decisão fechada):** o `POST /v1/sync/push` **não** é um command-bus alternativo — é **transporte de lote** que carrega exatamente os mesmos comandos dos endpoints REST por ação. O **admin online** chama `POST /v1/<domain>/<action>` direto; o **motorista offline** enfileira na outbox e o lote replica o mesmo contrato de comando quando há sinal. Um único contrato de comando, dois modos de entrega.

**Por que REST e não um `/commands` único:** observabilidade por operação (log/APM/gateway), políticas por rota no edge (rate-limit, authz grossa), cache HTTP nas consultas (`GET` cacheável/condicional) e tooling de contrato (OpenAPI/SDK por operação).

---

## Convenções (valem para todos os contratos)

Ver detalhes em [`../dominios.md`](../dominios.md) ("Regras transversais" + princípio 7).

1. **Identidade + idempotência:** todo write carrega **um `id` UUIDv7 do cliente** = id do evento/entidade criado **e** chave de idempotência. **Não** existe `command_id` à parte. Ids são **opacos** ao usuário e ficam **fora do path** — o que vai no path é o `<domain>/<action>`; os ids viajam no **corpo** (comandos) ou na **query string** (consultas). Exceção documentada: `GET /v1/media/{media_id}` (fetch de binário). **Endereçamento (decidido):** usa-se o **próprio UUIDv7 interno** como parâmetro de identificação na API (query/body) e na URL da Central web quando o deep-link exigir — **sem slug nem id público à parte** (Central é interna/autenticada; o vazamento de timestamp do UUIDv7 é risco aceito). Ver princípio 7 em [`../dominios.md`](../dominios.md). **Deep-links** (Central e push) seguem o **mesmo endereçamento** — `?route_id=<uuid>`, `?producer_id=<uuid>` etc., e o destino de notificação é resolvido por um **resolvedor único `destino → rota`** (não por número de tela). *(O protótipo ainda usa slug `?rota=<slug>` e número de tela nas notificações — migrar para UUIDv7 na implementação.)*
2. **Tenant e autor vêm do token:** `company`, papéis (`roles[]`), `autor` e `origem` **nunca** vão no payload — o servidor os carimba a partir do access token. Autorização = papel-de-ação ∈ `roles[]`.
3. **Origem = papel-de-ação do comando** (motorista vs admin/laticínio), carimbada pelo servidor.
4. **Resultado offline-aware:** comandos de campo são *aceitos por padrão*; validações que bloqueariam viram **soft** (`aceito-com-sinalização`). **Hard reject** só p/ malformado, autoridade revogada, ou invariante impossível de sinalizar. Resultado por comando: `aceito | aceito-com-sinalização | duplicado | rejeitado(motivo)` — rejeitados ficam visíveis.
5. **Projeção por causalidade explícita** (`substitui_id`), nunca relógio (exceto telemetria de Rastreamento).
6. **Paginação — cursor keyset, sem `total`.** Consultas de lista **potencialmente grandes** (produtores, localidades, membros, feed, histórico) usam **cursor opaco baseado em chave** (keyset) e envelope uniforme **`{ items[], next_cursor }`** (params `cursor?`, `limit?`). **Não há contagem total de resultados** no envelope (evita `COUNT` caro e é estável sob inserções concorrentes — alinhado ao cursor do `/v1/sync/pull`). `next_cursor` ausente/nulo = fim. **Exceções (recorte naturalmente limitado):** o **Painel do dia** (`dashboard/daily`) e as **filas agrupadas por dia** (`collection/conflicts`, `collection/loose-entries`) **não paginam** por padrão (o recorte do dia/pendente cabe numa página) — caem no cursor só se um recorte crescer muito. **Contadores de UI** com significado de produto (badge "X ativos", `pending-counts`, `unread-count`, somas de litros, tamanho do roster) **não** são metadado de paginação: são **campos/consultas próprios** e permanecem.

### Legenda de marcadores

- 🔁 **multi-componente** — a mesma consulta/comando serve vários componentes/telas.
- 🌐 **web-only** — só existe na Central web (ex.: percurso/mapa por heartbeat).
- 📴 **offline (motorista)** — comando via outbox / consulta via pull unificado.
- 📤 **lane de mídia** — referencia `media_id`; binário sobe fora da outbox.
- ⚠ **a reconciliar / grilar** — decisão fina ainda em aberto.

### Template de cada contrato

```
## Comandos (escrita)
### `domain/action` · POST /v1/domain/action · papel-de-ação · [📴|🌐]
- Payload: { … }   (sem company/origem/autor — token)
- Efeito / Idempotência / Validação (soft|hard)

## Consultas (leitura)
### `domain/action` · GET /v1/domain/action · [🔁|🌐|📴]
- Parâmetros: …   (query string)
- DTO: { … }
- Telas: …
```

> No campo `type` da outbox (offline), o comando é identificado por `<domain>/<action>` — o mesmo string do path REST sem o `/v1/`.

---

## Mapa dos contratos

| Domínio | Arquivo | Núcleo |
|---|---|---|
| **Coleta (+reconciliação)** | [`coleta.md`](./coleta.md) | run, ledger de litros, correção, avulsas (loose), conflitos, finalizar/reabrir/entrega — `/v1/collection/*` |
| **Rotas** | [`rotas.md`](./rotas.md) | modelos, `compose-localities` (versiona) vs `describe`/`configure-quality` (não versiona), `roster` — `/v1/routes/*` |
| **Catálogo** | [`catalogo.md`](./catalogo.md) | produtores/localidades, composição versionada (incl. `set-producer-active`) — `/v1/catalog/*` |
| **Qualidade** | [`qualidade.md`](./qualidade.md) | submissão por localidade, config dirige o form (100% soft, sem trava) — `/v1/quality/*` |
| **Rastreamento** | [`rastreamento.md`](./rastreamento.md) | heartbeat (lane best-effort), percurso; **última posição via `dashboard/daily?incluir_posicao`** (sem endpoint standalone) |
| **Autenticação** | [`autenticacao.md`](./autenticacao.md) | OTP→sessão→access token, sessões, perfil |
| **Acesso & Convites** | [`acesso-convites.md`](./acesso-convites.md) | memberships, papéis, convites, gestão de equipe |
| **Notificações** | [`notificacoes.md`](./notificacoes.md) | feed por destinatário, estado de leitura, contadores |
| **Mídia** | [`midia.md`](./midia.md) | upload resumível, biblioteca, rotas-que-usam |
| **Mensageria** | [`mensageria.md`](./mensageria.md) | entrega interna (OTP/convite/push) + status |
| **Composições de leitura** | [`composicoes.md`](./composicoes.md) | Painel, Detalhe da rota, Histórico, contadores de pendências |
| **Sync (transporte)** | [`sync.md`](./sync.md) | envelope push/pull, lane de mídia, status à UI |

> **Super admin / Plataforma:** contratos adiados por decisão (console à parte). Não documentados aqui.
