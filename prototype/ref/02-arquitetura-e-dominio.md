# Sessão 2 — Arquitetura e Domínio

[← Voltar ao Índice](./00-indice.md)

> Entrevista principal, descendo a árvore de decisões da raiz (conectividade) até a
> stack. Formato de cada item: **Pergunta** · **Recomendação** · **Decisão**.
> Onde o usuário sobrepôs a recomendação, está marcado com ⮕ **(sobreposto)**.

---

### Q1 — Conectividade
- **Pergunta:** o app do motorista precisa funcionar offline durante a coleta?
- **Recomendação:** offline-first de verdade.
- **Decisão:** **Offline-first.** Implica IDs gerados no cliente, fila de sync e servidor
  como árbitro na reconciliação.

### Q2 — Rota vs. coleta do dia
- **Pergunta:** como tratar "rota padrão" vs. "coleta do dia"?
- **Recomendação:** template reutilizável + snapshot diário.
- **Decisão:** **Template + snapshot diário.** Edição do admin só vale para coletas futuras.

### Q3 — Quem cria a coleta do dia
- **Pergunta:** quem cria a "Coleta do dia" e quando?
- **Recomendação:** o app cria localmente ao "iniciar".
- **Decisão:** **App cria localmente (UUID) ao iniciar**, a partir do template já baixado.
  Sem job noturno.

### Q4 — Localidade × Produtor
- **Pergunta:** qual a relação entre localidade (parada) e produtor?
- **Recomendação:** localidade tem 1..N produtores.
- **Decisão:** **Localidade tem 1..N produtores**; coleta registrada
  **por produtor**; produtor pertence a uma localidade. A relação 1..N independe de o
  tanque ser comunitário ou próprio — esse conceito não existe no sistema.

### Q5 — Registro de coleta ⮕ (sobreposto)
- **Pergunta:** quais desfechos uma visita a produtor pode ter (Coletado/Recusado/Sem produção)?
- **Recomendação:** enum de desfecho com motivo de recusa.
- **Decisão do usuário:** **só "coletado" com quantidade, que pode ser zero.** Valor é
  **imutável**; correção = **novo registro que substitui** (estilo CQRS/event-sourcing, mas
  simples, sem framework).

### Q6 — Motivo do zero/recusa ⮕ (sobreposto)
- **Pergunta:** registrar motivo quando a quantidade for zero?
- **Recomendação:** observação opcional em texto livre.
- **Decisão do usuário:** **não capturar motivo — só o número.**

### Q7 — Módulo de qualidade ⮕ (sobreposto)
- **Pergunta:** o que o módulo de qualidade captura (temperatura/alizarol/lacre)?
- **Recomendação:** o trio clássico.
- **Decisão do usuário:** **adiar.** Módulo **opcional**, sistema funciona sem ele; forma
  futura é um **formulário genérico** (temperatura, pH, vídeo do alizarol). Reservar só a
  costura (seam).

### Q8 — Isolamento multi-tenant
- **Pergunta:** como isolar dados entre companhias?
- **Recomendação:** banco único + `company_id` por linha.
- **Decisão:** **DB único, `company_id` em toda tabela de negócio**, filtro central via middleware.

### Q9 — Identidade e papéis
- **Pergunta:** como modelar identidade/papéis multi-companhia?
- **Recomendação:** usuário global + membership `(user, company, role)` + super admin global.
- **Decisão:** **exatamente isso.** Mesmo usuário pode ser admin **e** motorista na mesma
  companhia (duas linhas). Papéis: admin, motorista.

### Q10 — Rota × Motorista
- **Pergunta:** como rotas se ligam a motoristas?
- **Recomendação:** 1 motorista padrão + substituto permitido.
- **Decisão:** **1 motorista padrão por rota; substituto permitido; associação frouxa.**

### Q11 — Auth offline
- **Pergunta:** como o motorista se mantém autenticado offline?
- **Recomendação:** sessão longa, nunca desloga no campo.
- **Decisão:** **Sessão offline longa**, token cacheado, dispositivo confiável.
  *(Revisado na Sessão 4: login por telefone/OTP.)*

### Q12 — Sincronização
- **Pergunta:** o que dispara o sync e como os dados fluem?
- **Recomendação:** automático ao detectar sinal + botão manual.
- **Decisão:** **Híbrido** — pull no início (escopado ao motorista), push oportunista em
  background, botão "sincronizar agora", push idempotente.

### Q13 — Plataforma do app ⮕ (sobreposto/ajustado)
- **Pergunta:** qual plataforma pro app do motorista?
- **Recomendação:** cross-platform Android-first.
- **Decisão do usuário:** **app cross-platform cobrindo Android e iOS** desde o começo.
  *(Revisado na Sessão 3: app único admin+motorista, views por papel.)*

### Q14 — Framework
- **Pergunta:** React Native ou Flutter?
- **Recomendação:** React Native/Expo (unifica linguagem com backend).
- **Decisão:** **React Native / Expo.**

### Q15 — Backend
- **Pergunta:** stack do backend?
- **Recomendação:** Node/TS + PostgreSQL + REST de sync.
- **Decisão:** **Node/TS (NestJS ou Fastify) + PostgreSQL + REST** com endpoints de sync.

### Q16 — Exclusão
- **Pergunta:** como tratar exclusão de produtor/localidade/parada?
- **Recomendação:** soft delete em tudo.
- **Decisão:** **Soft delete.** Remover parada = editar a lista do template; nada com
  histórico é apagado.

### Q17 — Geolocalização
- **Pergunta:** pra que serve a geo no evento de coleta?
- **Recomendação:** captura + validação suave.
- **Decisão:** **Captura sempre + validação suave** (marca "fora do esperado", nunca bloqueia).

### Q18 — Saída / pagamento ⮕ (ajustado)
- **Pergunta:** o sistema calcula pagamento?
- **Recomendação:** só volume + export agora.
- **Decisão do usuário:** **volume agora; pagamento como módulo futuro (seam).**

### Q19 — Fim do dia ⮕ (refinado depois)
- **Pergunta:** o motorista finaliza a coleta?
- **Recomendação:** finalizar explícito + correção até sync.
- **Decisão (refinada na Sessão 3):** finalizar **hard** pro motorista; **só o admin** corrige
  depois.

### Q20 — Coletas duplicadas
- **Pergunta:** como resolver dois runs na mesma rota/data (titular + substituto)?
- **Recomendação:** aceita ambos, projeta por (rota,data), sinaliza conflito.
- **Decisão:** **Aceita os dois; sinaliza conflito pro admin; nada é descartado automaticamente.**

---

> Decisões #21–#25 (reabrir, "excluir"=0, heartbeats indefinidos/particionados, frequência,
> reconciliação) surgiram como refinamentos trazidos pelo usuário — ver **Sessão 3**.
