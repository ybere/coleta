# Sessão 3 — Refinamentos: Finalização, Heartbeat e Persistência

[← Voltar ao Índice](./00-indice.md)

> Aqui o usuário trouxe um bloco de decisões diretas que refinaram o núcleo. Formato:
> **Decisão do usuário** · **Consequência travada**. Uma pergunta de afinação (partição)
> foi feita por mim no meio.

---

## 3.1 Finalização e correção

- **Após finalizar, o admin ainda corrige; o motorista não insere novos eventos.**
  - ⮕ **#18 revisada:** finalizar é **hard** pro motorista (bloqueia). Correções pós-finalização
    são do **admin** (eventos `origem = admin` que substituem).
  - Todo `EventoColeta` passou a carregar **`origem ∈ {motorista, admin}` + `autor_id`** para
    auditoria.

## 3.2 Heartbeat (rastreamento)

- **A cada 10 min, com sinal, o motorista em rota envia um heartbeat ao servidor, guardado e
  mostrado ao admin com a rota seguida e a localização mais atual.**
  - **Pergunta minha — captura offline?** Recomendação: capturar sempre, enviar com sinal.
  - **Decisão:** capturar sempre (online/offline), enviar oportunisticamente → admin vê a
    "rota seguida" completa (atrasada nos trechos sem sinal) + última posição.
  - *(Revisado na Sessão 5: captura passa a ser só em primeiro plano.)*

## 3.3 Reabertura, correção com rota fechada e exclusão

- **Admin pode reabrir uma rota, mas isso só afeta a visão do motorista.**
  - ⮕ **#21:** reabrir reabilita a entrada do motorista (volta o app pra "em andamento");
    painel mostra "reaberta".
- **Admin pode adicionar medidas para um produtor mesmo com a rota fechada.**
  - Confirma #18: admin append eventos a qualquer momento.
- **Não é possível apagar uma coleta; só substituir por uma coleta com "0".**
  - ⮕ **#22:** "excluir" = evento substituto com quantidade 0; a projeção pega o último.

## 3.4 Persistência da trilha

- **A trilha de heartbeats fica guardada indefinidamente.**
- **A tabela será particionada por data.**
  - **Pergunta minha — granularidade?** Recomendação: mensal.
  - **Decisão:** ⮕ **#23 — partição mensal** (range partitioning no timestamp), retenção indefinida.

## 3.5 Rotas, associação e reconciliação

- **As rotas podem ser nomeadas com o dia da semana; um motorista pode ter várias rotas; a
  associação fica frouxa por enquanto.**
  - ⮕ **#24 (forma original):** nome livre por dia da semana, sem motor de agenda.
    *(Reformulado na Sessão 5: frequência = composição da rota, sem dia alternado por produtor.)*
- **A reconciliação é tarefa do admin, não do motorista.**
  - ⮕ **#25:** reconciliação via totais de volume; o app do motorista não reconcilia.

## 3.6 Versionamento de composição (rotas e localidades)

> Refinamento trazido pelo usuário (esquema estilo CQRS-lite). Confirma e detalha **Q2**
> (template + snapshot diário) e **§3.3** (membership). Decisão **#26**.

- **Rota** = `id`, `nome`, `id_empresa`, com ao menos uma **versão** inicial. **Localidade** =
  `id`, `nome`, `id_empresa`, `localizacao_texto`, `coordenadas`, também com versão.
  - ⮕ **#26:** a entidade carrega os **atributos mutáveis**; a **composição** vive em
    **versões imutáveis** (append-only), com `criada_em` + autor. Toda rota/localidade nasce
    com a v1.
- **Compor versiona; descrever não.**
  - Adicionar/remover **localidade de uma rota** → nova versão da rota.
  - Adicionar/remover **produtor de uma localidade** → nova versão da localidade.
  - Mudar **nome / localização (texto) / coordenadas** da localidade → **não** versiona
    (só log de auditoria interno). Idem **nome / dia da semana / motorista** da rota.
- **Validade da versão = momento da edição** (knowledge time, `criada_em`); sem vigência
  futura agendada.
- **Membership por id + resolução na coleta.** A versão da rota guarda o **conjunto de
  localidades por id** (não fixa a versão da localidade); a versão da localidade guarda os
  **produtores**. A "lista efetiva de produtores" só existe **no momento da coleta**, que
  **snapshota o roster resolvido** — esse snapshot é a fonte de verdade para exibir/corrigir
  o passado; mudanças futuras de composição **não reescrevem** coletas antigas. (Coerente com
  Q2 e [C7](./05-revisao-de-consistencia.md): a coleta é o run com UUID e o snapshot a acompanha.)
- **Versionamento é detalhe de implementação — invisível na UI.** Nenhum texto de usuário
  menciona "versão". Comunicar o **efeito** ("vale a partir de agora; as coletas já feitas
  continuam como estavam") e, quando útil, um histórico **"O que mudou nesta rota"** em
  linguagem corrente, **sem numeração**. Público rural/leigo — ver [Sessão 4, Parte A](./04-views-e-fluxos.md).
