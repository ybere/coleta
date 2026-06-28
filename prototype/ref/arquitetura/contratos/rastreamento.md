# Contrato — Domínio Rastreamento (heartbeat + trilha)

> Telemetria de posição do app do motorista. **Não é estado de negócio.** Alimenta a "última posição" do Painel ([tela 13](../../telas/13-painel.md)) e o percurso/mapa (web-only, mesma tela). Captura no app do motorista — consentimento em [tela 02 (permissão)](../../telas/02-permissao.md) e rastreio ativo em [tela 04 (rota)](../../telas/04-rota.md). Convenções gerais em [`00-indice.md`](./00-indice.md); fundamentos em [`../dominios.md`](../dominios.md).
>
> Convenções (decididas — ver "Regras transversais" em `dominios.md`): `company` e papéis vêm do **token** (nunca do payload); ids são **opacos** ao usuário. **Exceção deliberada deste domínio:** projeção por **relógio** (timestamp), não por causalidade — é o único caso onde o tempo vale, porque é telemetria e não estado.

---

## Modelo (decisão fechada)

- Heartbeat **NÃO** é comando do ledger: viaja por **lane própria fire-and-forget**, **fora da outbox** (batch de pontos quando há sinal), **sem idempotência por id** e **sem ordenação causal** — perda é tolerável.
- **"Última posição"** = `max(timestamp)`; **percurso** = série ordenada por **tempo**. Único domínio onde o relógio vale (telemetria, não estado de negócio).
- Captura só em **primeiro plano** (app aberto, janela ~10min) — a trilha tem buracos por design (C4). **Retenção indefinida**, tabela **particionada por data (mensal)**.
- **Geo é validação suave**, nunca bloqueia (Q17). Permissão de localização é **estado local do dispositivo** (F8); negar **degrada** para "sem mapa do trajeto", **não trava a coleta**.

---

## "Comandos" (lane de telemetria, não outbox de negócio)

> **Transporte:** lane própria fire-and-forget — `POST /v1/tracking/heartbeats` (online) com batch de pontos. **NÃO** passa pelo `POST /v1/sync/push` (não é outbox de negócio) nem usa o envelope de sync ou os resultados por comando (`aceito | duplicado | …`) descritos em [`00-indice.md`](./00-indice.md). É best-effort: o cliente despacha e segue. `company`/`autor` são carimbados pelo servidor a partir do token. O consentimento (`tracking/location-consent`, quando ativado) usa `POST /v1/tracking/location-consent`.

### tracking/heartbeats · POST /v1/tracking/heartbeats · papel-de-ação: motorista · lane best-effort fire-and-forget (fora da outbox, não usa `/v1/sync/push`) 📴
- **Payload:** `{ pontos[] { run_id, timestamp, lat, lng, acuracia } }`. **Batch** de pontos.
- **Sem id de idempotência** — perda de pontos é tolerável; reenvio/duplicata não é tratado.
- **Efeito:** anexa os pontos à trilha do run. **Não** retorna resultado por ponto.
- **Sem ordenação causal:** os pontos são guardados como telemetria bruta; a ordem só importa na leitura (por `timestamp`).

### tracking/location-consent · POST /v1/tracking/location-consent · papel-de-ação: motorista ⚠
- **Telemetria OPCIONAL / futura** — **não há tela que escreva isto no servidor.** A [tela 02](../../telas/02-permissao.md) hoje **só persiste localmente** (AsyncStorage); a permissão do SO é estado do dispositivo (F8).
- **Payload (proposto):** `{ id, decisao: permitida | adiada, origem: app }`.
- **Efeito (proposto):** registrar a decisão de consentimento para auditoria/telemetria.
- Documentado como **opcional/futuro** — ver Pendências.

---

## Consultas / projeções (leitura)

> Projeções de telemetria, **ordenadas por `timestamp`** (exceção ao princípio de causalidade — ver [`00-indice.md`](./00-indice.md), convenção 5).

### tracking/last-position · GET /v1/tracking/last-position · papel-de-ação: admin · 🔁
- **Parâmetros:** `data`, `rota_id?`.
- **DTO** (por rota/motorista): `{ rota_id, motorista_id, ultima_posicao { lat, lng }, atualizado_em, min_desde_heartbeat }`.
- `ultima_posicao` = ponto de `max(timestamp)`; `min_desde_heartbeat` = quão "fresca" está a posição.
- Geralmente consumida **dentro da composição** `dashboard/daily` (ver [`composicoes.md`](./composicoes.md)) via flag `incluir_posicao` — compõe o Painel ([tela 13](../../telas/13-painel.md)) numa só chamada.

### tracking/route-trail · GET /v1/tracking/route-trail · papel-de-ação: admin · 🌐 web-only
- **Parâmetros:** `rota_id`, `data`.
- **DTO:** `{ rota_planejada (geometria), trail[] { lat, lng, timestamp } (heartbeats ordenados por tempo), posicao_atual? { lat, lng }, pins[] { localidade_id, estado: done | current | todo } }`.
- Alimenta o percurso/mapa da [tela 13](../../telas/13-painel.md) (só web).
- A **linha do tempo de paradas** (`stops[]`) pertence à **Coleta** (`collection/run-detail`, ver [`coleta.md`](./coleta.md)) — aqui só se **referencia**, não se duplica.

---

> **Nota (protótipo × real):** no protótipo a posição é uma coordenada **esquemática 0–100**; o DTO real expõe **lat/lng geográfico**. A ordenação por `timestamp` é deliberada e **exclusiva deste domínio** (vs. causalidade explícita nos demais).

---

## Pendências / a grilar

- **Cadência e limite do batch** de heartbeats (intervalo de captura, nº máx. de pontos por envio).
- **Janela de retenção configurável** (hoje indefinida; partição mensal por data).
- **Consentimento como telemetria de servidor** — manter `tracking/location-consent` (sim/não) ou continuar só local.
- **Tempo-real** (WebSocket/SSE) sobre a mesma lane, em fase futura.
- **Formato exato de geo/acurácia** — unidades, precisão, definição de "fora do esperado".
