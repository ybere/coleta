# Sessão 4 — Views, UX e Fluxos

[← Voltar ao Índice](./00-indice.md)

> Duas partes: a definição da estrutura de telas (app único, views por papel) e a
> entrevista detalhada dos fluxos. Formato dos fluxos: **Pergunta** · **Recomendação** ·
> **Decisão**, com ⮕ **(sobreposto)** onde o usuário ajustou.

---

## Parte A — Estrutura de Views

- **Decisão do usuário:** **um app único** para admin e motorista; as views mudam conforme os
  **papéis** da pessoa. UX pensada para público **não técnico**.
  - ⮕ **#13 revisada:** app único (RN/Expo), telas liberadas por papel; super admin recomendado
    em console web à parte (ponto em aberto).
- Resultado detalhado na **documentação de telas** ([`telas/00-indice.md`](./telas/00-indice.md)):
  telas por papel (acesso, coleta no campo, fim do dia, gestão), componentes, estados e padrões
  reutilizáveis. O **mapa de navegação** entre telas está em [`map.html`](../map.html). *(Telas do
  super admin seguem em aberto — ver "Pontos ainda em aberto" no [índice](./00-indice.md).)*

---

## Parte B — Entrevista de Fluxos

### F1 — Iniciar coleta (frescor da rota)
- **Recomendação:** pull fresco se online; cache se offline; bloqueia só se nunca baixou.
- **Decisão:** **aceita a recomendação.**

### F2 — Ordem das paradas
- **Recomendação:** ordem é sugestão, registra em qualquer ordem.
- **Decisão:** **aceita.**

### F3 — "Não registrado" vs. "registrado 0"
- **Recomendação:** distinguir pendente de 0; avisar no finalizar, sem zerar sozinho.
- **Decisão:** **aceita.**

### F4 — Produtor fora do snapshot
- **Recomendação:** coleta avulsa (litros + nota + geo, marcada) → fila de revisão.
- **Decisão:** **aceita.**

### F5 — Dia anterior não finalizado ⮕ (sobreposto/ampliado)
- **Recomendação:** pedir pra finalizar/enviar a antiga antes de iniciar a nova.
- **Decisão do usuário:** aceita **e** acrescenta: **o admin também pode finalizar** rotas em
  aberto; **confirmação obrigatória** ao finalizar, para **ambos os papéis**.

### F6 — Eventos tardios pós-finalização
- **Recomendação:** aceitar e sinalizar ("lançado após finalização") → fila de revisão.
- **Decisão:** **aceita.**

### F7 — Entrada de volume ⮕ (sobreposto)
- **Recomendação:** litros com decimal (vírgula).
- **Decisão do usuário:** **só litros inteiros, sem decimal.**

### F8 — Permissão de localização / consentimento ⮕ (sobreposto/ajustado)
- **Recomendação:** tela de consentimento + permissão; negou, degrada (não bloqueia).
- **Decisão do usuário:** pedir permissão **uma vez na instalação**, com explicação; negou,
  rastreio degrada; **não** re-perguntar por rota.

### F9 — Resolução de conflito (N medições por produtor)
- **Recomendação:** por produtor — admin escolhe o valor certo de cada produtor.
- **Decisão:** **aceita** ⮕ **(ampliado):** pode haver **mais de duas medições** no mesmo produtor
  (titular, substituto, apoio) e o admin pode **registrar o valor do laticínio** quando nenhuma
  está certa. O **mesmo produtor pode estar em mais de um conflito** (dias/rotas diferentes). No
  painel web, conflitos ficam **agrupados por dia**, em blocos de ação independentes.

### F10 — Resolução da coleta avulsa
- **Recomendação:** vincular a existente / criar-e-vincular / descartar.
- **Decisão:** **aceita.**

### F11 — Acesso e onboarding ⮕ (sobreposto)
- **Recomendação:** convite por e-mail/telefone com link de senha + fallback.
- **Decisão do usuário:** **sem e-mail.** Login e comunicação por **SMS/WhatsApp** (componente
  abstraído). Convite = admin cadastra **telefone + papéis** e envia mensagem com **link +
  código assinado**; ao abrir o link, cria a associação à companhia + membership.

### F12 — Montar rota (produtores incluídos)
- **Recomendação:** todos os produtores ativos da localidade entram automaticamente.
- **Decisão:** **aceita.**

### F13 — Notificações ⮕ (ajustado)
- **Recomendação:** pull no MVP; só o convite é mensagem ativa.
- **Decisão do usuário:** **MVP pull**, mas toda a lógica de notificação **abstraída** para
  virar push sem retrabalho.

### F14 — Entrega do leite no laticínio (novo)
- **Decisão do usuário:** após **finalizar** a coleta (que continua **hard/obrigatória**, F5),
  o app oferece uma **confirmação OPCIONAL de que o motorista entregou o leite no laticínio**.
  Não se confunde com finalizar nem com o envio de dados (sync): é um evento **posterior e
  separado** — o motorista finaliza no campo e só depois chega ao laticínio e descarrega.
  - **Encaixe:** na **tela de sucesso** da finalização (botões *Sim, já entreguei* / *Confirmar
    depois*) e como um **card opcional "entrega pendente" no Início**, para confirmar ao chegar.
  - **Status** reflete no **Histórico** (Entregue × Entrega pendente).
  - **Nunca bloqueia** — pode ser pulada; o fechamento da rota não depende dela.
