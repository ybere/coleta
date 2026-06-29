# API em Fastify, não NestJS

A sessão de arquitetura deixou "NestJS ou Fastify" em aberto (Q15). Decidimos **Fastify**
por **leveza/menos boilerplate**, **controle direto da arquitetura** e preferência pessoal —
o desenvolvedor **não trabalhará mais com NestJS**.

## Por que isto é surpreendente (e por isso registrado)

O ambiente do desenvolvedor tem skills que presumem **NestJS + TypeORM + DDD**
(`backend.add-entity`) e **transpose de DTOs do NestJS para um SDK** (`sdk.transpose-dtos`).
Um leitor futuro veria essas skills e suporia NestJS. **Elas não se aplicam a este projeto.**

## Consequências

- Sem scaffolding/camadas do Nest: a API usa **fatias verticais por domínio**
  (`src/modules/<domain>/`) montadas como **plugins Fastify**, com camadas escritas à mão.
- O SDK **não** é transposto de DTOs; é derivado dos **contratos Zod** (ver ADR-0003).
- Validação via `fastify-type-provider-zod` em vez dos pipes/decorators do Nest.
