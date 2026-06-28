# Coleta de Leite — Documentação da Entrevista (Índice)

> Registro completo das interações que desenharam o sistema, dividido em **sessões**.
> Cada sessão é um arquivo próprio. Os dois documentos vivos de especificação ficam
> listados ao final.

---

## Sessões

| # | Sessão | Conteúdo | Arquivo |
|---|--------|----------|---------|
| 1 | **Contexto e Escopo Inicial** | Idioma, método e descrição bruta do sistema | [`01-contexto-e-escopo.md`](./01-contexto-e-escopo.md) |
| 2 | **Arquitetura e Domínio** | Entrevista principal — decisões 1 a 20 (conectividade, modelo, multi-tenant, identidade, stack) | [`02-arquitetura-e-dominio.md`](./02-arquitetura-e-dominio.md) |
| 3 | **Refinamentos** | Finalização hard, heartbeat, reabertura, "excluir"=0, partição, rotas, reconciliação e versionamento de composição (decisões 21–26) | [`03-refinamentos.md`](./03-refinamentos.md) |
| 4 | **Views, UX e Fluxos** | App único por papel + entrevista detalhada de fluxos (F1–F13) | [`04-views-e-fluxos.md`](./04-views-e-fluxos.md) |
| 5 | **Revisão de Consistência** | 7 contradições/lacunas resolvidas (C1–C7) + falsas contradições | [`05-revisao-de-consistencia.md`](./05-revisao-de-consistencia.md) |

---

## Como ler

- Para entender **como** chegamos a cada decisão (pergunta, recomendação, escolha), leia as
  **sessões 1 a 5** na ordem.
- Para o **estado final consolidado** do design, use a **especificação consolidada** abaixo —
  ela já incorpora todas as decisões e revisões.

## Especificação consolidada

> Os documentos únicos planejados originalmente (`design-coleta-leite.md` e `views-ux-coleta-leite.md`)
> não foram produzidos como arquivos isolados; o conteúdo deles passou a viver nas fontes abaixo.

| O que contém | Onde está |
|--------------|-----------|
| **Telas (Views & UX)** — telas por papel, componentes, estados e padrões reutilizáveis | [`telas/00-indice.md`](./telas/00-indice.md) (um arquivo por tela em `telas/`) |
| **Mapa de navegação** — fluxo entre telas | [`map.html`](../map.html) |
| **Domínio, decisões e fluxos** — modelo de dados, ciclo de vida, papéis, stack, fluxos (F1–F14) e notas de consistência | Sessões 2–5: [`02-arquitetura-e-dominio.md`](./02-arquitetura-e-dominio.md) · [`03-refinamentos.md`](./03-refinamentos.md) · [`04-views-e-fluxos.md`](./04-views-e-fluxos.md) · [`05-revisao-de-consistencia.md`](./05-revisao-de-consistencia.md) |
| **Mapa de domínios** — bounded contexts orientados a caso de uso, base para os contratos de API | [`arquitetura/dominios.md`](./arquitetura/dominios.md) |

---

## Pontos ainda em aberto

- **Super admin:** console web à parte (decidido); contratos detalhados adiados.
- **Login:** ~~OTP puro vs. telefone + senha~~ → **resolvido: OTP por telefone, sem senha** (ver [`arquitetura/dominios.md`](./arquitetura/dominios.md) §1).

## Próximos passos possíveis

- Schema SQL concreto (DDL com partições e índices).
- Contrato dos endpoints de sync (push/pull, deltas, idempotência).
- Protótipo HTML clicável do fluxo do motorista.
