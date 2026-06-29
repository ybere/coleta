# Mapa de Domínios — Coleta de Leite

> Decomposição do sistema em **domínios (bounded contexts)** orientados a **casos de uso**, não a entidades de banco. Base para extrair os **contratos de API** (comandos/consultas), considerando que **um mesmo endpoint pode servir vários componentes** e que casos de uso podem ser mais ricos que um CRUD.
>
> Fonte de domínio: [`../02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) · [`../03-refinamentos.md`](../03-refinamentos.md) · [`../04-views-e-fluxos.md`](../04-views-e-fluxos.md) · [`../05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md). Decisões deste documento foram tomadas em entrevista dedicada (grill).

---

## Princípios transversais (decididos)

1. **Offline-first é só do motorista.** Admin e super admin operam online. IDs gerados no cliente (ver princípio 7); o servidor é árbitro na reconciliação (Q1).
2. **Sincronização não é domínio de negócio — é transporte.** A fila offline, o batching push/pull escopado e a idempotência por UUID são um **envelope** que carrega **comandos de caso de uso** dos domínios. Cada domínio define seus comandos; o transporte os entrega quando há sinal. Escrever em campo nunca exige token vivo (vai para a fila); só o sync/pull exige — e eles já exigem sinal.
3. **Autenticação e Tenancy são domínios distintos.** Identidade prova o humano; Tenancy diz o que ele pode em cada empresa.
4. **Modelo de token em duas camadas.** `Session` longa (prova o humano, deslizante, encerrável) → trocada pelo sistema por um **access token curto, escopado a UMA empresa/papel**, sem re-OTP. Trocar de empresa = novo access token, mesma sessão.
5. **Canais de saída são abstraídos.** Um domínio transversal de Mensageria/Entrega isola SMS/WhatsApp (→ push). Auth, Convites e Notificações não conhecem o provedor (F13).
6. **Mídia é transversal.** Fotos/áudios/vídeos — incl. uploads do motorista (evidência de qualidade) e a Biblioteca reutilizável. Binários sobem por **lane dedicada resumível, separada da outbox** de comandos; comandos referenciam `media_id` e não esperam o byte (ver §11 e "Lane de mídia").
7. **Identidade: UUIDv7, gerável no cliente, opaca ao usuário.**
   - **Gerador único em todos os sistemas: UUIDv7** (app, web, servidor). Ordenável por tempo → boa localidade de índice B-tree no Postgres, mantendo a geração no cliente (offline-first). O **id do cliente é a PK real** e serve de **identidade + chave de idempotência** do write (ver "Push — outbox"); não há `command_id` separado.
   - **Ids são opacos ao usuário final** — nunca exibidos como dado de negócio. (Nota: UUIDv7 embute timestamp; mais uma razão para não expô-lo.)
   - **Ids ficam fora do path.** Na superfície REST (`/v1/<domain>/<action>`) o **path carrega só o `domain/action`**, nunca o id — ids viajam no corpo (comandos) ou na query (consultas). Exceção documentada: `GET /v1/media/{media_id}` (fetch de binário).
   - **Endereçamento (decidido): UUIDv7 interno**, sem slug nem id público à parte — na API (query/body) e na URL da Central web quando o deep-link exigir. A Central é interna/autenticada; o vazamento de timestamp do UUIDv7 é **risco aceito** (não se monta máquina de slug/handle por estética). *(Atualiza a posição inicial de "preferir não expor em URLs": para esta ferramenta interna, expor o UUIDv7 é aceitável.)*

---

## Domínios de negócio (core)

### 1. Autenticação & Identidade
Prova **quem é a pessoa** e mantém o registro do humano. Não conhece empresa.
- **Casos de uso:** iniciar desafio (telefone → OTP); confirmar OTP → emitir `Session`; renovar `Session` (deslizante a cada sync, teto absoluto ~90 dias); trocar `Session` por access token curto escopado à empresa ativa; encerrar `Session` (sair / matar dispositivo); editar perfil do humano (nome, telefone, idioma — "Meus dados").
- **Conceitos:** `User` (um por telefone, global); `Session` (por dispositivo/login, várias simultâneas, política por superfície — app = longa offline, web = online padrão).
- **Depende de:** Mensageria (entrega do OTP).
- **Decisão (grill) — login:** **OTP por telefone, sem senha** (entregue via Mensageria — SMS/WhatsApp). Valida OTP → emite a **sessão longa deslizante**. Offline-first ok: loga uma vez com sinal, sessão dura ~90 dias deslizando a cada sync. O mesmo telefone com membership em várias empresas **escolhe a empresa** e recebe o **access token** com `roles[]` daquela company (sem re-OTP).
- **Decisões:** login uniforme telefone+OTP, sem e-mail/senha (C-falsas/F11); sessão longa offline + dispositivo confiável (Q11); revogação em camadas — encerrar `Session` mata um login; revogar membership corta a empresa.

### 2. Acesso & Vínculos (Tenancy)
O que a pessoa **pode fazer e onde**.
- **Casos de uso:** listar/registrar `Membership (user, company, role)`; definir empresa ativa; "ver o app como" (admin/motorista); **convidar**; **aceitar convite**; reenviar/desativar/reativar pessoa (soft); revogar acesso à empresa.
- **Decisão (grill) — convite (sem e-mail):** admin cria convite com **telefone + papel(is)** para a company; o sistema **notifica via Mensageria** (SMS/WhatsApp). O convidado **loga por OTP naquele telefone** → o convite pendente daquele número **vira membership ativo** com os papéis definidos (se já tem sessão, a company aparece para entrar). **Convite é agregado próprio** com estados **pendente/aceito/expirado/revogado**; reenvio reusa o mesmo. Consentimento explícito + auditoria do "pendente".
- **Depende de:** Identidade, Administração da Plataforma (Company), Mensageria (envio do convite).
- **Decisões:** mesmo usuário pode ser admin **e** motorista, inclusive na mesma empresa (Q9); admin convida só a **própria** empresa (C5); papéis: admin, motorista.

### 3. Administração da Plataforma (super admin)
Raiz do multi-tenant. Ator global, superfície própria (console).
- **Casos de uso:** ciclo de vida da `Company` (criar/configurar/suspender); operações **cross-company** de usuários e memberships.
- **Depende de:** Identidade, Acesso.
- **Decisões:** DB único, `company_id` em toda tabela de negócio, filtro central (Q8); super admin cuida do cross-companhia (C5). *(Telas do super admin seguem em aberto na doc de telas.)*

### 4. Catálogo (Produtores & Localidades)
Master data da rede coletada.
- **Casos de uso:** cadastrar/editar produtor (nome, localidade, telefone, ativo); criar/editar localidade (nome, localização-texto, coordenadas); mover produtor entre localidades; soft delete.
- **Conceitos:** produtor pertence a **1** localidade; localidade tem **1..N** produtores (Q4). **Versionamento de composição** (#26): add/remover produtor da localidade → nova versão da localidade (guarda os ids dos membros); mudar nome/coordenadas/telefone → não versiona (só auditoria).
- **Decisão (grill):** **`ativo` também versiona** a localidade — (des)ativar um produtor entra/sai da composição → nova versão (preço: uma versão por toggle, em troca de fidelidade histórica explícita do que estava ativo). Mover produtor de localidade = remover de A (nova versão de A) + adicionar em B (nova versão de B). A resolução do roster (F12) lê a versão vigente da localidade.
- **Depende de:** — (referenciado por Rotas).

### 5. Rotas
Modelos de rota e **origem do snapshot** da Coleta.
- **Casos de uso:** criar rota; **compor localidades** da rota; **descrever** (nome, dia da semana, motorista padrão+substituto); **configurar o exame de qualidade**; **resolver o roster da rota numa data** (rota→localidades→produtores ativos) — consumido pela Coleta.
- **Conceitos:** **versionamento de composição** (#26): add/remover localidade → nova versão da rota; mudar nome/dia/motorista → não versiona. Versão = knowledge time (`criada_em`), sem vigência futura. **UI nunca expõe "versão"** — comunica só o efeito ("vale a partir de agora; coletas já feitas continuam como estavam") + log "o que mudou nesta rota".
- **Decisão (grill) — comandos separados por efeito:**
  - `comporLocalidades` (add/remover localidade) → **nova versão** (append-only).
  - `descrever` (nome/dia/motorista padrão+substituto) e `configurarQualidade` → **atualizam atributos SEM versionar** (só log de auditoria).
  - `resolverRoster(rota, data)` → **consulta** (não comando); a run **snapshota** a config/roster no `iniciar`.
- **Depende de:** Catálogo (localidades/produtores), Mídia (vídeo na config).
- **Decisões:** 1 motorista padrão + substituto, associação frouxa (Q10); frequência = composição da rota, sem dia alternado por produtor (C2); montar rota inclui todos os produtores ativos da localidade (F12).

### 6. Coleta (run + ledger + reconciliação)
O coração. Inclui a apuração do admin (decisão da entrevista: Coleta + Reconciliação = um domínio).
- **Casos de uso (motorista):** iniciar coleta (cria run com UUID local + **snapshot do roster resolvido**); registrar litros por produtor (inteiros, pode ser 0; **evento imutável**, origem=motorista); coleta avulsa (produtor fora do snapshot, exige litros > 0, não conta no total até vínculo); confirmar entrega no laticínio (opcional, pós-finalização); **finalizar** (hard — bloqueia novos eventos do motorista).
- **Casos de uso (admin/laticínio):** corrigir valor (novo evento origem=admin/laticínio que substitui; vale com rota fechada; "excluir" = registrar 0); **reabrir** rota (reabilita a entrada do motorista); detectar e **resolver conflitos** (2+ runs no mesmo `(produtor, data)`: escolher uma medição **ou** digitar valor do laticínio; +de 2 medições; agrupados **por dia** em blocos independentes); **vincular avulsa** (vincular / criar-e-vincular / descartar).
- **Conceitos:** identidade do run = **UUID** (a tupla `(company, rota, data, motorista)` é descritiva, sem índice único — C7). Projeção do "valor atual": `substitui_id` = correção (último da cadeia vence, automático); runs independentes = conflito (decisão do admin grava evento origem=admin) — C3. Todo evento carrega `origem ∈ {motorista, admin}` + autor (§3.1).
- **Depende de:** Rotas (resolver roster), Qualidade, Rastreamento.

### 7. Qualidade (módulo opcional)
Form genérico dirigido pela config da rota; o sistema funciona sem ele.
- **Casos de uso:** renderizar o formulário a partir da config **congelada no snapshot do run**; **submeter resultado por localidade** (anexa mídia via `media_id`).
- **Decisão (grill) — escopo/agregado:** submissão = **agregado próprio** (`submission_id`), **ligada à localidade** (`run_id` + `localidade_id` + tipo: coleta/teste), feita **pelo motorista durante a run**. Desacoplada do ledger de Coleta (a coleta finaliza independente da qualidade; qualidade pendente é projeção própria). **A análise de qualidade por produtor é fase futura** — fora do run e fora do app do motorista; **não entra no contrato agora**.
- **Decisão (grill) — config 100% soft, sem trava:** a config (dona em Rotas, congelada no run) define **quais testes/que evidência capturar por localidade** — e nada mais. Faltante (submissão ou evidência) = **pendência sinalizada**, que **NUNCA bloqueia** — nem o save da submissão, nem o finalizar. **Removidos** (revisão de grill, otimização prematura): a trava hard-local de evidência **e** o flag `bloquear_finalizar`/seu gate. Qualidade é puramente "aceita-e-sinaliza", como geo/temperatura.
- **Depende de:** Rotas (config do exame), Mídia (evidência/vídeo).
- **Decisões:** módulo opcional, ligável por rota; forma futura é form genérico — reservar só a costura (Q7).

### 8. Rastreamento (heartbeat / trilha)
Onde o motorista passou.
- **Casos de uso:** capturar heartbeat (1º plano, ~10min, com e sem sinal — envia oportunisticamente); montar a **trilha por run**; servir o **percurso** ao painel (linha do tempo + mapa) e a **última posição** ao Painel.
- **Decisão (grill) — transporte:** heartbeat **não é comando do ledger**: viaja por **lane própria fire-and-forget**, fora da outbox (batch de pontos quando há sinal), **sem idempotência por `command_id` e sem ordenação causal** — perda é tolerável. Cada ponto referencia `run_id` + `timestamp` + `lat/lng/acurácia`. **"Última posição" = max(timestamp); percurso = série ordenada por tempo** — **único caso onde o relógio vale** (é telemetria, não estado de negócio).
- **Conceitos:** captura só em **primeiro plano** (app aberto) — trilha tem buracos (C4); retenção **indefinida**, tabela **particionada por data** (mensal, #23).
- **Depende de:** — (referencia o run da Coleta).
- **Decisões:** captura sempre que em 1º plano, online/offline; validação suave de geo, nunca bloqueia (Q17).

---

## Domínios transversais

### 9. Mensageria / Entrega
Envio abstrato de mensagens. **Consumido por:** Auth (OTP), Acesso (convite), Notificações (push futuro).
- **Casos de uso:** entregar mensagem a um destino (telefone) por um canal (SMS/WhatsApp hoje; push depois); retry; troca de provedor isolada.
- **Decisão (grill) — infra interna, request-to-deliver tipado + status:** **sem endpoints de UI**. Outros domínios pedem entrega via **comando interno** = destinatário + **classe de canal** (`telefone | push`) + template + dados, **idempotente pela chave do solicitante** (ex.: `convite_id`, `otp_id`). Para a classe `telefone`, o **canal é padrão do servidor — WhatsApp prioritário com fallback automático para SMS** (não escolhido pelo chamador nem pelo usuário). Mensageria escolhe o provider, tenta/retenta (backoff) e **registra status** (enfileirado/enviado/entregue/falhou) via **webhook autenticado**, consultável para auditoria/reenvio. Não é domínio de negócio voltado ao app.
- **Decisão:** componente abstraído desde já para virar push sem retrabalho (F13).

### 10. Notificações
Feed/inbox por usuário. Referencia o item de origem para navegação; detém o **estado de leitura/entrega**, não o estado de negócio.
- **Casos de uso:** outros domínios **publicam** eventos notáveis (conflito detectado, avulsa pendente, convite, rota reaberta, coleta enviada); listar feed; marcar lido; levar à tela certa.
- **Decisão (grill) — itens armazenados com estado de leitura:** eventos de negócio **geram itens de notificação persistidos por destinatário** (papel/usuário na company), com **lido/não-lido + timestamp** e referência ao item de origem. Permite marcar lido, histórico e disparar entrega (Mensageria/push). **Badges/contadores somam não-lidos.** Desacopla "o fato" (ledger) de "avisei fulano".
- **Decisão:** MVP **pull**; lógica abstraída para virar **push** (via Mensageria) sem retrabalho (F13).

### 11. Mídia
Ativos: fotos, áudios, vídeos. **Biblioteca** = subconjunto reutilizável/curado.
- **Casos de uso:** upload (incl. evidência/vídeo do motorista); armazenar/servir; gerir biblioteca (renomear, listar, "rotas que usam", remover); referenciar mídia por id.
- **Decisão (grill) — upload:** o app **gera `media_id` (UUID) na captura** e já referencia esse id no comando de negócio (ex.: `quality/submit` carrega `media_id`), que sincroniza normalmente pela outbox **mesmo antes do byte subir**. Os bytes sobem por **lane própria resumível/chunked, direto ao storage via URL pré-assinada** quando há sinal. Servidor concilia por `media_id`; **estado da mídia: pendente/enviando/disponível/falha**. O comando **não espera** o upload (preserva offline-first).
- **Consumido por:** Qualidade (evidência), Rotas (vídeo na config).

---

## Sincronização (transporte, não-domínio)
Envelope offline-first que carrega comandos de caso de uso. Híbrido — pull no início, push oportunista, botão manual, idempotente (Q12). Detalhamento do envelope na seção seguinte.

---

## Fundamentos de contrato (envelope de sync) — decididos

> Decisões da entrevista que moldam **todos** os contratos. Comandos = casos de uso (não CRUD); leitura = pull unificado.

### Push — outbox de comandos tipados
- O app mantém uma **outbox** = log append-only **ordenado** de **comandos tipados por caso de uso** (ex.: `collection/record-liters`, `collection/finalize`).
- Cada comando: `id` (UUIDv7 do cliente = **identidade do write + chave de idempotência**; é o id do evento/entidade criado — **não** há `command_id` à parte, ver princípio 7), `type` (= `<domain>/<action>`, o mesmo string do path REST sem `/v1/`), `payload`, `occurred_at` (relógio do cliente), `aggregate_id` (ex.: id do run — **ordem causal** por agregado). Ator/empresa são resolvidos no servidor a partir do access token, não viajam no payload.
- Push (`POST /v1/sync/push`) envia o **lote em ordem**; o servidor **dedup pelo `id` do write** e responde **resultado por comando** (aceito / aceito-com-sinalização / duplicado / rejeitado) → o app poda a outbox com precisão.
- **Online vs offline:** o **admin** dispara cada comando direto no endpoint REST `POST /v1/<domain>/<action>`; o **motorista** offline enfileira na outbox e o lote replica o **mesmo contrato de comando**. Sync é batching sobre os mesmos comandos REST, não um command-bus à parte.

### Pull — unificado por cursor
- **Um** endpoint de pull; escopo derivado do **access token** (empresa + papel).
- **Cursor opaco:** vazio = **snapshot** do conjunto de trabalho ("antes do dia"); preenchido = **delta** desde então. Retorna bundle agrupado por tipo de recurso + próximo cursor.
- Internamente **composto por provedores de delta por domínio** (transporte agrega) → cada domínio dono do seu delta, mas o app faz **1 chamada** (serve vários componentes).

### Escopo do pull do motorista (conjunto de trabalho offline)
- **Todas as rotas próprias** (não só a de hoje) + composição/**roster resolvido** + **produtores ativos das localidades** dessas rotas + **config de qualidade** + **mídia referenciada** + **histórico recente** + **avisos**.
- Busca "fora da rota" (tela 08) opera **sobre esse cache**; produtor fora dele → **avulsa** (F4). **Assumir rota de colega** = **pull pontual** (exige sinal — C1), fora do pull inicial.

### Resolução do roster e snapshot do run
- **Rotas (servidor)** detém a resolução `rota→localidades→produtores` (#26); o **pull entrega o roster já resolvido** por rota própria.
- Ao **"iniciar" offline**, o run **congela essa cópia** como seu snapshot (fonte de verdade do run — C7/§3.6). No sync, o servidor **grava o run com o snapshot do cliente e não re-resolve** (mudanças futuras de composição não reescrevem coletas antigas).
- Snapshot = produtores (id + identidade de exibição) + referência da rota + config de qualidade vigente.

### Lane de mídia (binários)
- Binários sobem por **lane dedicada, resumível**, chave `media_id` (UUID do cliente), **separada da outbox** de comandos.
- Comandos **referenciam `media_id`** e são **aceitos sem o binário** (referência pendente); o resultado da qualidade não espera o vídeo. Mídia dreina **oportunisticamente** (preferir wifi); UI mostra "pendente de envio". **Comandos têm prioridade**.

### Super admin (Administração da Plataforma)
- **Console web à parte**, online-only. Domínio definido em casos de uso; **contratos detalhados adiados** (foco no core operacional + tenancy). Bootstrap de empresas por **seed/script** até o console existir.

---

## Regras transversais de caso de uso — decididas

> Valem para **todos** os comandos/consultas — não se re-discutem por domínio.

### Autorização & escopo
- Toda autorização vem do **access token** = `(empresa, roles[])` — o mesmo usuário pode ter **vários papéis na mesma empresa**, então papel é **lista**.
- Cada comando declara os papéis que podem emiti-lo; autorização = papel-de-ação ∈ `roles[]`.
- **`company_id` nunca vem do payload** — sempre do token (guarda central de tenant).
- **"Ver como"** só re-escopa para um papel que o usuário **tem** (membership); escrever exige o papel correspondente, senão é preview de leitura.

### Origem & autoria (carimbadas pelo servidor)
- A **origem** do evento (motorista/admin) e o **autor** são **carimbados pelo servidor** a partir do contexto autenticado — nunca do payload.
- **Origem = papel-de-ação do comando:** `collection/record-liters`/`collection/finalize` → origem=motorista; `collection/correct-value`/`collection/resolve-conflict`/`collection/reopen` → origem=admin. Inequívoco mesmo com os dois papéis em `roles[]`.

### Resultado/validação (offline-aware)
- Comandos de campo são **aceitos por padrão**: validações que "bloqueariam" viram **soft** → **aceito + sinalizado** para a fila de revisão (geo fora do esperado, lançado após finalização, avulsa).
- **Hard reject** só para: comando malformado, autoridade revogada/expirada, ou invariante impossível de sinalizar (ex.: run inexistente).
- Resultado por comando: `aceito` | `aceito-com-sinalização` | `duplicado` | `rejeitado(motivo)`. **Rejeitados ficam visíveis** (não somem silenciosamente).

### Ordenação & projeção do ledger
- **Causalidade explícita**, nunca relógio: **correção** = cadeia `substitui_id` (último da cadeia vence; ids encadeados dão visibilidade da cadeia de ações); ordem de aplicação por `aggregate_id` + sequência da outbox.
- **Conflito** (2+ runs no mesmo `(produtor, data)`) **não auto-resolve** — o sistema **sinaliza e o admin decide** qual vale; a escolha grava evento origem=admin (C3).
- `occurred_at` (cliente) e `received_at` (servidor) são **informativos/exibição**, nunca desempate de valor.

---

## Composições de leitura (não são domínios)
Consultas que **cruzam vários domínios** — onde um endpoint tende a servir múltiplos componentes:
- **Painel do admin:** Coleta (rotas hoje, status, totais, conflitos) + Rastreamento (percurso/mapa) + Reconciliação.
- **Histórico do motorista:** Coleta (coletas passadas, totais da semana, status enviado/entrega).
- **Tela de Avisos:** Notificações.

---

## Fase de contratos — ESCRITA (✅ primeira passada)
Os contratos de todos os domínios foram extraídos das **31 telas** e escritos em [`contratos/`](./contratos/) — ver o índice [`contratos/00-indice.md`](./contratos/00-indice.md) (superfície HTTP, convenções, marcadores).

> **Decisão de superfície (pós-primeira-passada):** a API é **RESTful** — cada caso de uso é um endpoint `/v1/<domain>/<action>` (comandos `POST`, consultas `GET`), nomes em **inglês kebab-case**. Substituiu o desenho inicial de `POST /commands` único. O offline do motorista mantém `POST /v1/sync/push` (lote) + `GET /v1/sync/pull?cursor=` carregando os **mesmos** comandos REST (sync = batching, não command-bus à parte). Mapa de domínios: coleta→collection, rotas→routes, catalogo→catalog, qualidade→quality, rastreamento→tracking, autenticacao→auth, acesso→access, notificacoes→notifications, midia→media, mensageria→messaging, painel→dashboard. Cobertos: **Coleta, Rotas, Catálogo, Qualidade, Rastreamento, Autenticação, Acesso/Convites, Notificações, Mídia, Mensageria**, mais **Composições de leitura** (Painel, Detalhe da rota, Histórico, contadores) e **Sync (transporte)**. Super admin/Plataforma seguem adiados.

### Sessão de grill — decisões (✅ todas resolvidas)
A 2ª sessão de grill fechou todas as pendências dos contratos. Cada contrato traz o detalhe na sua seção "Pendências / a grilar" (marcadas ✅). Resumo por domínio:
- **Transversais:** paginação = **cursor keyset, sem `total`** no envelope (convenção 6); endereçamento = **UUIDv7 interno** em query/body e URL (sem slug/handle público).
- **Auth:** OTP **6 dígitos**; access token **sempre explícito** (`confirm-otp` retorna `{ session, companies[] }`); troca de telefone em **dois passos** (`request-phone-change` + `confirm-phone-change`); `end-session` com `session_id?` + `escopo: atual|todas`; rate-limit OTP **baseline** (60s/5h/10min/5 tentativas, telefone+IP); perfil **fica sob `auth`**.
- **Acesso/Convites:** convite duplicado = **hard reject guiado**; aceite = **automático (OTP) + explícito (tela 16)**; revogar convite = **sem UI** (só expira); **empresa nunca sem admin** = hard reject; lista ordena **pendentes→ativos A–Z→inativos**; detalhe = **endpoint próprio** (`access/member`).
- **Catálogo:** `compose-locality` **removido** (redundante; órfão impossível); **adicionado** `set-locality-active` (arquivar só se vazia/sem uso); lista 21 = **busca + localidade + ativo**.
- **Rotas:** tela 25 expõe **`motorista_substituto_id`** (toggle `bloquear_finalizar` **removido**); `compose-localities` = **conjunto-alvo** (backend diffa); status de execução **fora** de `routes/list`.
- **Qualidade:** **100% soft, sem trava** — evidência soft (config só diz o que capturar); `bloquear_finalizar`/gate e a trava hard-local **removidos** (otimização prematura); reentrada = **encadeia `substitui_id`**.
- **Coleta:** bulk-zero = **N eventos** `record-liters(0)`; snapshot = **nomes denormalizados**; `geo = { lat, lng, accuracy_m, captured_at }` (soft); filtros admin = **intervalo de data**.
- **Rastreamento:** cadência/batch = **dimensões** (números na impl.); retenção = **12 meses configurável** (partição mensal); consentimento = **persistido no servidor**; painel = **polling MVP** (WS/SSE futuro).
- **Notificações:** retenção = **partição mensal, delete depois**; marcar-lido = **automático ao abrir**; **sem filtro por categoria** agora; fan-out = **mapa fechado** por categoria.
- **Mídia:** remover em uso = **bloquear com lista**; rotas-que-usam = **contador eager + lista lazy**; biblioteca = **vídeo+foto+áudio** (`upload-asset`); upload = **resumível + re-emitir ao expirar**; limites = defaults calibráveis.
- **Mensageria:** canal = **padrão do servidor: WhatsApp prioritário → SMS fallback** (não configurável); **webhook autenticado** de status; `entregue` = **best-effort por canal**; templates = **enxuto** (OTP+convite); rate-limit = destinatário+company+canal.
- **Sync/Composições:** **erro+retry por item**; **status da lane de mídia** exposto; **cursor de pull** exposto; lote rejeitado = **aborta o lote**; painel ordena **status→nome sem paginação**; total da run = **todos do roster**; `driver-history`/`pending-counts` **canônicos no domínio** (composições referenciam).

### Contratos detalhados do super admin
Adiados por decisão (console à parte).
