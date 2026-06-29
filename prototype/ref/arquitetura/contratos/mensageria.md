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
- **Payload** (`type: "messaging/deliver"`): `chave_solicitante` (ex.: `otp:<id>` / `convite:<id>` — **chave de idempotência**), `canal: telefone | push` (**classe de canal**, não o transporte concreto), `destinatario` { `telefone?` | `device_token?` }, `template`, `dados` { … }. O chamador **não** escolhe SMS vs WhatsApp: para a classe `telefone`, a Mensageria aplica internamente **WhatsApp→SMS** (server policy); `push` (APNs/FCM) segue separado, para notificações.
- **Efeito:** **enfileira e entrega**. Mensageria seleciona o provider do canal, dispara e passa a rastrear status. Status inicial: **`enfileirado`**.
- **Idempotência:** pela `chave_solicitante` — reenvio com a mesma chave é a **mesma entrega lógica** (não duplica destinatário), apenas **novo disparo controlado** (incrementa `tentativas`). Não cria entrega nova. **Nota:** a idempotência é pela **chave do solicitante**, **não** pelo UUID do write — quem cria a chave é o domínio chamador.

> ⚠ **Canal = padrão do servidor.** Para entrega por **telefone**, a ordem é fixada pela **Mensageria**: **WhatsApp prioritário** com **fallback automático para SMS**. Essa política é **padrão do servidor** — **não** é configurável pelo admin (não é campo no convite, ver [`acesso-convites.md`](./acesso-convites.md)) **nem** pelo usuário/chamador. **Não existe `canal_preferido`** no `auth/request-otp` (ver [`autenticacao.md`](./autenticacao.md)) — **não há preferência de canal do chamador**. Há, sim, **fallback automático de canal** em caso de falha: esgotadas as re-tentativas com backoff no canal prioritário (WhatsApp), a Mensageria faz **fallback para SMS** (ver "Política de retry/backoff e fallback de canal" em Pendências).

---

## Consulta (auditoria / reenvio)

> **Não voltada ao app.** Uso **interno/admin** para auditar e disparar reenvio. Sem tela no protótipo.

### `messaging/delivery-status` · GET `/v1/messaging/delivery-status` · interno/admin · ⚠ (sem tela)
- **Parâmetros (query):** `chave_solicitante`.
- **DTO:** { `chave_solicitante`, `canal`, `status: enfileirado | enviado | entregue | falhou`, `tentativas`, `ultimo_erro?`, `atualizado_em` }.

---

## Webhook de status (callback do provider)

> Como o **provider** reporta o desfecho de volta para a Mensageria. **Callback provider → servidor** — **não** é comando de domínio nem é chamado por outros domínios da app. Endpoint próprio, consumido apenas pelo provider.

### `messaging/status-callback` · POST `/v1/messaging/status-callback` · callback (provider → servidor)
- **Natureza:** **callback do provider → servidor**. Não é comando de domínio e **não** é invocado por Auth, Convites ou Notificações — só o **provider** chama esta rota.
- **Auth:** **autenticado por assinatura** do provider — não aceita callback não assinado/forjado.
- **Idempotente:** reprocessar o **mesmo evento** = **no-op** (mesmo desfecho aplicado uma única vez por entrega/evento; callbacks repetidos não duplicam efeito).
- **Payload:** desfecho **por evento**, no **formato do provider** (`entregue` | `falhou` + metadados), **assinado**.
- **Efeito:** atualiza `status` / `tentativas` / `ultimo_erro` / `atualizado_em` da **entrega correspondente**, casada pela **referência do provider / `chave_solicitante`** (mesma entrega lógica consultável em [`messaging/delivery-status`](#messagingdelivery-status--get-v1messagingdelivery-status--internoadmin---sem-tela)).
- **Best-effort por canal:** o sinal de `entregue` reportado varia conforme o canal — ver "Confiabilidade de 'entregue' por canal" em Pendências.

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

- **Catálogo de templates** — ✅ **resolvido**: começa **enxuto** com os templates necessários hoje — **OTP** (login) e **convite**. As **variáveis de `dados` são definidas por template** em config/código. **Versionamento e fallback de template ficam para fase futura** (fora de escopo agora).
- **Política de retry/backoff e fallback de canal** — ✅ **resolvido**: para entrega por **telefone**, **WhatsApp é o canal prioritário** com **fallback automático para SMS** — política **padrão do servidor**, **não** escolhida pelo admin nem pelo chamador. A Mensageria primeiro **retenta no canal prioritário** (WhatsApp) com **backoff exponencial** (ex.: até 3 tentativas); **esgotadas as re-tentativas no canal prioritário**, faz **fallback para SMS** e retenta. Só após falhar **também** no canal de fallback a entrega vai a `falhou`.
- **Webhook de status do provider** — ✅ **resolvido**: **sim**, o provider reporta `entregue`/`falhou` via **webhook** → atualiza `status`/`tentativas`/`ultimo_erro` da entrega. Webhook **autenticado** (assinatura do provider) e **idempotente**. Detalhe em "Webhook de status (callback do provider)" acima.
- ✅ **Rota do webhook (resolvido):** o callback de status do provider passa a ter rota explícita `POST /v1/messaging/status-callback` (autenticado por assinatura, idempotente) — fecha o inventário da superfície.
- **Rate-limit** — ✅ **resolvido**: **dimensões fixadas** — limites por **destinatário**, por **company** e por **canal**. Ao estourar, **enfileira ou recusa** conforme política. **Números a calibrar na implementação.**
- **Confiabilidade de "entregue" por canal** — ✅ **resolvido**: `entregue` é **best-effort por canal** — SMS (DLR quando disponível), WhatsApp (recibos por etapa), push (token aceito ≠ exibido). **Nada bloqueia** em cima de `entregue`; expõe-se o **melhor sinal disponível** de cada canal.
