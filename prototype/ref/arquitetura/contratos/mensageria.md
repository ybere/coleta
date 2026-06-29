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

> ⚠ **Canal ≠ escolha do admin.** A escolha **SMS vs WhatsApp** é decisão da **Mensageria/provider**, **não** um campo que o admin preenche ao criar convite (ver [`acesso-convites.md`](./acesso-convites.md)). O `canal_preferido` do `auth/request-otp` (ver [`autenticacao.md`](./autenticacao.md)) é **só uma preferência** — Mensageria pode honrar ou não conforme disponibilidade/política **na seleção inicial do canal**. Após o canal escolhido, **não há fallback automático de canal** em caso de falha de envio: a re-tentativa ocorre **no mesmo canal** (ver "Política de retry/backoff" em Pendências).

---

## Consulta (auditoria / reenvio)

> **Não voltada ao app.** Uso **interno/admin** para auditar e disparar reenvio. Sem tela no protótipo.

### `messaging/delivery-status` · GET `/v1/messaging/delivery-status` · interno/admin · ⚠ (sem tela)
- **Parâmetros (query):** `chave_solicitante`.
- **DTO:** { `chave_solicitante`, `canal`, `status: enfileirado | enviado | entregue | falhou`, `tentativas`, `ultimo_erro?`, `atualizado_em` }.

---

## Webhook de status (interno)

> Como o **provider** reporta o desfecho de volta para a Mensageria. **Não voltado ao app** — endpoint interno consumido apenas pelo provider.

- **Fluxo:** o provider chama o webhook reportando `entregue` / `falhou` → Mensageria atualiza `status` / `tentativas` / `ultimo_erro` da entrega correspondente.
- **Autenticado:** o webhook valida a **assinatura do provider** (não aceita callback não assinado/forjado).
- **Idempotente:** callbacks repetidos para o mesmo evento **não duplicam efeito** (mesmo desfecho aplicado uma única vez por entrega/evento).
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
- **Política de retry/backoff e fallback de canal** — ✅ **resolvido**: **só retry no mesmo canal**, com **backoff exponencial** (ex.: até 3 tentativas). **Não há fallback de canal** — a Mensageria **não troca de canal automaticamente** ao falhar (ex.: não faz WhatsApp → SMS). Esgotadas as tentativas no canal, a entrega vai a `falhou`.
- **Webhook de status do provider** — ✅ **resolvido**: **sim**, o provider reporta `entregue`/`falhou` via **webhook** → atualiza `status`/`tentativas`/`ultimo_erro` da entrega. Webhook **autenticado** (assinatura do provider) e **idempotente**. Detalhe em "Webhook de status (interno)" acima.
- **Rate-limit** — ✅ **resolvido**: **dimensões fixadas** — limites por **destinatário**, por **company** e por **canal**. Ao estourar, **enfileira ou recusa** conforme política. **Números a calibrar na implementação.**
- **Confiabilidade de "entregue" por canal** — ✅ **resolvido**: `entregue` é **best-effort por canal** — SMS (DLR quando disponível), WhatsApp (recibos por etapa), push (token aceito ≠ exibido). **Nada bloqueia** em cima de `entregue`; expõe-se o **melhor sinal disponível** de cada canal.
