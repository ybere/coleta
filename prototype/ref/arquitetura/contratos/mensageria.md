# Contrato — Domínio Mensageria / Entrega (transversal, infraestrutura interna)

> **Não há tela no protótipo.** Mensageria é **infraestrutura interna** consumida por outros domínios — não tem endpoints de UI, não aparece nas 31 telas. Este contrato é o **acordo interno** entre quem pede entrega e quem entrega. Ver fundamentos em [`../dominios.md`](../dominios.md) e mapa em [`00-indice.md`](./00-indice.md).
>
> Convenções (decididas — ver `00-indice.md` "Convenções" e princípio 7 em `dominios.md`): `company` vem do **token/contexto** do solicitante (nunca do payload); idempotência por **chave do solicitante** (não pelo UUID do write, porque quem cria a chave é o domínio chamador — ex.: `otp:<id>`, `convite:<id>`).
>
> **Transporte (REST):** mensageria é **interna (m2m)**, **sem tela** — não é exposta à UI, mas segue a mesma convenção REST dos demais contratos. Comando: `POST /v1/messaging/deliver` (interno). Consulta: `GET /v1/messaging/delivery-status` (interno/admin). Não há lane offline (motorista) nem command-bus genérico — apenas estes endpoints REST internos.

---

## Modelo (decisão fechada)

- **Interna, request-to-deliver tipado + status de entrega.** Outros domínios pedem entrega via **comando interno** = destinatário + canal + template + dados.
- **Idempotente pela chave do solicitante** (ex.: `otp:<id>`, `convite:<id>`): reenvio = **mesma entrega lógica**, novo disparo controlado.
- Mensageria **escolhe o provider**, **tenta/retenta** e **registra status** (`enfileirado | enviado | entregue | falhou`), consultável p/ **auditoria/reenvio**. Canais: **SMS/WhatsApp** hoje; **push (APNs/FCM)** depois.
- **Auth, Convites e Notificações NÃO conhecem o provedor** (F13). Quem pede entrega não escolhe provider, não trata retry, não vê API de gateway.

---

## Comando (interno)

> Chamado por **outro domínio** (não pela UI). `company` carimbada pelo contexto do solicitante; `origem`/`autor` não se aplicam (é máquina-a-máquina interno).

### `messaging/deliver` · POST `/v1/messaging/deliver` · interno (m2m) · 📴-agnóstico
- **Payload** (`type: "messaging/deliver"`): `chave_solicitante` (ex.: `otp:<id>` / `convite:<id>` — **chave de idempotência**), `canal: sms | whatsapp | push`, `destinatario` { `telefone?` | `device_token?` }, `template`, `dados` { … }.
- **Efeito:** **enfileira e entrega**. Mensageria seleciona o provider do canal, dispara e passa a rastrear status. Status inicial: **`enfileirado`**.
- **Idempotência:** pela `chave_solicitante` — reenvio com a mesma chave é a **mesma entrega lógica** (não duplica destinatário), apenas **novo disparo controlado** (incrementa `tentativas`). Não cria entrega nova. **Nota:** a idempotência é pela **chave do solicitante**, **não** pelo UUID do write — quem cria a chave é o domínio chamador.

> ⚠ **Canal ≠ escolha do admin.** A escolha **SMS vs WhatsApp** é decisão da **Mensageria/provider**, **não** um campo que o admin preenche ao criar convite (ver [`acesso-convites.md`](./acesso-convites.md)). O `canal_preferido` do `auth/request-otp` (ver [`autenticacao.md`](./autenticacao.md)) é **só uma preferência** — Mensageria pode honrar, degradar ou trocar conforme disponibilidade/política.

---

## Consulta (auditoria / reenvio)

> **Não voltada ao app.** Uso **interno/admin** para auditar e disparar reenvio. Sem tela no protótipo.

### `messaging/delivery-status` · GET `/v1/messaging/delivery-status` · interno/admin · ⚠ (sem tela)
- **Parâmetros (query):** `chave_solicitante`.
- **DTO:** { `chave_solicitante`, `canal`, `status: enfileirado | enviado | entregue | falhou`, `tentativas`, `ultimo_erro?`, `atualizado_em` }.

---

## Consumidores

> Quem chama `messaging/deliver`, com que chave, e onde está o contrato do chamador.

| Domínio chamador | Uso | Chave de idempotência | Contrato |
|---|---|---|---|
| **Autenticação** | envio do **OTP** (código de login) | `otp:<id>` | [`autenticacao.md`](./autenticacao.md) |
| **Acesso & Convites** | envio do **convite**; **reenvio reusa a mesma chave** (não duplica) | `convite:<id>` | [`acesso-convites.md`](./acesso-convites.md) |
| **Notificações** | **push** (futuro — APNs/FCM) | (a definir) | [`notificacoes.md`](./notificacoes.md) |

> O chamador **não** conhece provider, retry nem gateway: só pede entrega tipada e, se quiser, consulta status pela chave.

---

## Pendências / a grilar

- **Catálogo de templates** — quais `template`s existem por canal, variáveis de `dados` esperadas por cada um, versionamento e fallback de template.
- **Política de retry/backoff e fallback de canal** — nº de tentativas, intervalos (backoff), e se/quando Mensageria troca de canal (ex.: WhatsApp → SMS) ao falhar.
- **Webhook de status do provider** — como o provider reporta `entregue`/`falhou` de volta (callback → atualiza `status`/`tentativas`/`ultimo_erro`); autenticação e idempotência do webhook.
- **Rate-limit** — por destinatário, por `company` e/ou por canal; comportamento ao estourar (enfileira, recusa, degrada).
- **Confiabilidade de "entregue" por canal** — quando o status `entregue` é confiável: SMS (DLR nem sempre disponível), WhatsApp (recibos por etapa), push (token válido ≠ exibido). Definir o que cada canal garante.
