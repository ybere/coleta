# Coleta

Sistema multi-tenant de coleta de leite para laticínios: motoristas percorrem
localidades e registram a produção dos produtores (offline-first), enquanto admins
configuram rotas, catálogo e reconciliam os dados. Este arquivo é **só glossário**.

> O glossário de **domínio profundo** (run, ledger, outbox, snapshot, roster,
> membership, avulsa, supersedes, reconciliação etc.) vive em
> [`prototype/ref/arquitetura/dominios.md`](./prototype/ref/arquitetura/dominios.md)
> e nas sessões de entrevista em [`prototype/ref/`](./prototype/ref/). Não duplicar aqui.

## Language

**Superfície**:
Um ponto de entrada distinto do sistema, com política e público próprios. As superfícies
são: o **App**, a **Admin Web**, a **API** e o console do super admin (adiado).
_Avoid_: plataforma, client (ambíguos)

**App**:
A superfície móvel (React Native/Expo) usada em campo. App **único** que serve admin e
motorista com **views por papel**; offline-first **apenas** para o fluxo do motorista.
Pasta: `apps/mobile`.
_Avoid_: app do motorista (serve o admin também), aplicativo, coleta-app

**Admin Web**:
A superfície web administrativa — interna, autenticada e **online-only**. Onde o admin
configura catálogo/rotas, acompanha o painel e reconcilia coletas. Pasta: `apps/web`.
_Avoid_: Central, painel web (o painel é uma tela dentro da Admin Web), dashboard

**API**:
A superfície de serviço (Fastify + PostgreSQL) que guarda o estado de negócio e o expõe como
recursos REST em `/v1/<domínio>/<recurso>`. Pasta: `apps/api`.
_Avoid_: backend, servidor (use "API" para a superfície)
