# Sessão 5 — Revisão de Consistência

[← Voltar ao Índice](./00-indice.md)

> Releitura de toda a conversa em busca de contradições e lacunas. Foram achadas três
> contradições, quatro subespecificações e três falsas contradições. Todas resolvidas por
> entrevista. Formato: **Problema** · **Recomendação** · **Decisão**.

---

## Contradições e lacunas resolvidas

### C1 — Substituto offline sem a rota do colega
- **Problema:** substituição permite assumir qualquer rota, mas o pull baixa só "as rotas dele"
  → substituto offline não tem a rota baixada.
- **Decisão:** pull baixa as **rotas próprias**; ação **"assumir outra rota"** faz um **pull
  pontual** (exige sinal no momento de assumir).

### C2 — Ruído crônico de pendentes (dias alternados) ⮕ (dissolvido pelo usuário)
- **Problema:** dias alternados + avisar todo pendente + todos os produtores na rota → aviso
  diário de pendência.
- **Esclarecimento do usuário:** **não existe "dia alternado" por produtor**; dias diferentes
  são **rotas diferentes** com localidades diferentes. Dentro de uma rota, todos os produtores
  são esperados em cada passagem; zero é raro.
- **Decisão:** frequência modelada pela **composição da rota**; o aviso de pendente é **sinal
  real** (mantido forte, não rebaixado).

### C3 — Projeção misturando correção e conflito
- **Problema:** "a projeção pega o último evento" tratava igual dois casos diferentes.
- **Decisão:** `substitui_id` = **correção** (último da cadeia vence, automático); **dois ou mais**
  eventos independentes de **runs diferentes** no mesmo `(produtor, data)` = **conflito** (sinaliza,
  admin decide; escolha grava evento `origem = admin` que substitui os demais — o valor pode ser
  uma das medições **ou um valor digitado pelo laticínio**).
- **Mais de um conflito por produtor:** como dias diferentes são rotas diferentes (ver C2), o mesmo
  produtor pode ter **conflitos independentes em dias/rotas distintos**; cada um é resolvido à parte.

### C4 — Heartbeat em segundo plano ⮕ (sobreposto)
- **Problema:** "captura a cada 10 min sempre" exige background, limitado por iOS/Android e por
  permissão "sempre".
- **Recomendação:** aproximado em background com permissão "sempre".
- **Decisão do usuário:** **só em primeiro plano** (app aberto). Basta permissão "durante o uso";
  a trilha tem buracos quando o app está fechado.

### C5 — Quem concede o papel de admin
- **Problema:** o convite deixa cadastrar "telefone + papéis"; faltava definir quem cria admin.
- **Decisão:** **admin** convida usuários da **própria companhia** (motoristas **e** admins);
  **super admin** cuida do cross-companhia.

### C6 — Coleta avulsa: localidade e contagem
- **Problema:** avulsa não tinha localidade definida nem regra de contagem no total.
- **Decisão:** **anexa a localidade atual** (ou só geo); **não conta no total** até o admin
  vincular (aparece como "não atribuído").

### C7 — Identidade da ColetaDoDia
- **Problema:** a tupla `(company, rota, data, motorista)` parecia chave única, mas a
  substituição cria um segundo run no mesmo `(rota, data)`.
- **Decisão:** identidade é o **UUID do run**; a tupla é **descritiva**, **sem índice único**.

---

## Falsas contradições (apenas esclarecidas no doc)

- **Editar template ≠ corrigir evento:** template editado vale só pro futuro; evento corrigido
  vale a qualquer hora. Objetos diferentes.
- **Offline é só do motorista:** admin e super admin operam online.
- **Login uniforme:** todos os papéis entram por **telefone + OTP**; não há e-mail/senha.
