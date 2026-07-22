# API REST orientada a recursos, com problem+json e criação idempotente

A API deixou de ser RPC-sobre-HTTP. Cada agregado é um **recurso** no plural, o id vive no path, e o
verbo carrega a intenção — `POST` cria, `PATCH` edita atributos, `PUT` afirma o estado de um
sub-recurso, `DELETE` remove. O resultado da operação passou a ser o **status HTTP**, não um campo
dentro de um corpo 200.

```
POST   /v1/catalog/producers            201 + Location, ou 200 se o id já existe
PATCH  /v1/catalog/producers/{id}       { name?, phone? }        — não versiona
PUT    /v1/catalog/producers/{id}/locality  { locality_id }      — versiona
PUT    /v1/catalog/producers/{id}/active    { active }           — versiona
GET    /v1/catalog/producers/{id}       200 | 404

POST   /v1/auth/otp                     202 (mensagem despachada)
POST   /v1/auth/otp/confirm             201 (a sessão é o que passa a existir)
POST   /v1/auth/access-tokens           201
DELETE /v1/auth/sessions/current?scope=all   204
```

Antes disso, tudo era `POST /v1/<domínio>/<ação>` — `create-producer`, `compose-localities`,
`set-membership-status` — e **todo** desfecho voltava em HTTP 200: `accepted`, `duplicate` ou
`rejected` com um `reason`. O `CONTEXT.md` chegava a chamar esse formato de REST.

## Considerações

- **Por que híbrido, e não um PATCH que decompõe tudo no servidor.** A alternativa era aceitar
  `PATCH /producers/{id}` com nome, localidade e ativo de uma vez, deixando o service diferenciar
  contra o estado atual e emitir as intenções de `@coleta/core` numa transação só. Isso tornaria o
  Save atômico — hoje um plano que falha no 2º de 3 passos deixa o produtor meio salvo. Mas apagaria a
  distinção que o domínio faz entre **editar** e **versionar**: mudar o nome de um produtor não mexe na
  composição de nenhuma localidade, enquanto movê-lo emite duas versões (saída da origem, entrada no
  destino) que o changelog e o roster leem depois. Um único PATCH esconderia essa diferença no corpo do
  request; sub-recursos separados a deixam legível na própria URL, e o audit continua sabendo qual
  intenção gerou qual versão. O preço aceito é que o Save continua sendo um plano ordenado no cliente
  (`apps/web/src/features/*/diff.ts`), agora encolhido: não constrói mais ids nem inspeciona status.

- **Por que um POST repetido devolve 200, e não 409.** O `duplicate` nunca foi um erro — era "sua
  retentativa já tinha dado certo". Ele é consumido como sucesso pelo plano de Save do web e é a base da
  outbox offline do App, que reenvia o mesmo comando até obter resposta. Traduzi-lo para 409 daria ao
  cliente o **mesmo** status para duas situações opostas: uma retentativa bem-sucedida e um conflito de
  verdade. Como o `parse` do SDK lança em tudo que não é 2xx, cada `catch` teria que reabrir o 409 e
  adivinhar qual dos dois casos era. Então o id continua sendo gerado no cliente e **é** o id do
  recurso: primeiro POST responde 201, um POST repetido com o mesmo id responde 200 com o recurso
  existente, e 409 fica reservado para conflito de estado real (`already invited`, `locality has active
  producers`). A alternativa idiomática — id no servidor mais header `Idempotency-Key` — exigiria uma
  tabela de chaves de idempotência que nenhuma tela pede hoje.

- **Por que o problem+json mantém os códigos com espaço.** As 19 razões de rejeição já eram códigos de
  máquina: `apps/web/src/features/team/InviteForm.tsx` mapeia `already a member` para pt-BR, e
  `MemberDetail.tsx` compara com `the company would be left without an admin`. Normalizá-las para
  kebab-case teria sido mais bonito e teria obrigado a reescrever essas tabelas, os textos do
  `LoginPage` e os testes que casam com elas — churn sem ganho. O RFC 9457 pede `type`, `title` e
  `status`; todos os três são **derivados** do código por `toProblem` (`packages/contracts/src/common/problem.ts`),
  então a única coisa que um autor de rejeição escreve continua sendo a string que já escrevia. O
  `code` do schema de leitura é `z.string()`, não o enum: um cliente jamais pode falhar ao **ler** um
  erro só porque o servidor aprendeu um código novo.

- **Por que o event id dos comandos não-criadores foi removido.** `move-producer`,
  `compose-localities`, `set-roles` e mais seis carregavam um `id: uuidV7` obrigatório que o servidor
  **nunca persistia e nunca deduplicava** — `appendVersion` gera o próprio uuid para a linha de versão,
  e o `cmd.id` só voltava ecoado em `accepted(cmd.id)`. Persistir esse id de verdade (coluna
  `command_id` com índice único) daria auditoria de procedência, mas é migração de schema que nenhuma
  tela pede. E o `PUT` que substituiu esses comandos já é idempotente por definição do método: repetir
  `PUT /producers/{id}/active {active:false}` dá o mesmo resultado sem token nenhum. O campo saiu.

- **Consequência semântica: `PUT` de um estado já vigente é sucesso, não recusa.** O comando
  `move-producer` rejeitava mover um produtor para a localidade onde ele já estava, porque um evento não
  acontece duas vezes. `PUT /producers/{id}/locality` afirma um estado desejado, e esse estado já é
  verdade — então é um no-op bem-sucedido, e o código `producer already in destination locality` deixou
  de existir. Mesma lógica vale para `PUT /routes/{id}/localities` com o conjunto atual: nenhuma versão
  nova.

- **Por que o refinamento do OTP não virou recurso.** `POST /v1/auth/otp/confirm` é um verbo num path,
  não um recurso. Em REST estrito ele seria `POST /v1/auth/sessions`, já que o que ele cria é uma
  sessão. Ficou como está por pedido explícito, e o custo é conhecido: `DELETE /sessions/current` fica
  sem um `POST` simétrico. Note também que `POST /otp` responde **202**, não 201 — não existe
  `GET /otp/{id}`, e ser ilegível é exatamente o propósito de um código de uso único.

- **A recusa é exceção, e por isso ela não pode rolar a transação de volta.** Trocar
  `return rejected(...)` por `throw new DomainError(...)` fez o `confirmOtp` perder o incremento do
  contador de tentativas: o `update` acontecia dentro da transação, e a exceção desfazia justamente a
  escrita que arma o bloqueio após 5 erros. A trava de força bruta de um código de 6 dígitos morria em
  silêncio. A transação do `confirmOtp` **retorna** o código de recusa e o `throw` acontece depois do
  commit (`apps/api/src/modules/auth/service.ts`). Vale a regra geral: uma recusa que precisa deixar
  rastro escrito é retornada, não lançada de dentro do `db.transaction`.

- **CORS.** `PATCH`, `PUT` e `DELETE` entraram na allowlist (`apps/api/src/server.ts`). Nenhum deles é
  método "simples" de CORS, então todos são pré-voados — o que é o gate funcionando, não um custo. A
  remoção do parser de `text/plain` continua sendo a outra metade da defesa de CSRF (ADR-0005).

Relacionado: [ADR-0003](0003-contratos-zod-fonte-unica.md) — o contrato Zod é fonte única, e é por isso
que o `typecheck` é o portão principal desta migração: um path ou verbo esquecido no SDK ou numa tela
quebra a build. [ADR-0005](0005-transporte-do-refresh-token-por-superficie.md) — o cookie de sessão tem
`Path=/v1/auth`, o que prende todo o cluster de autenticação sob esse prefixo.
