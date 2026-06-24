# Sessão 1 — Contexto e Escopo Inicial

[← Voltar ao Índice](./00-indice.md)

> Esta sessão captura o ponto de partida: o problema, o idioma de trabalho e a
> descrição bruta do sistema, antes de qualquer decisão de design.

---

## 1.1 Idioma e método

- **Idioma de trabalho:** português.
- **Método combinado:** entrevista minuciosa, uma pergunta por vez, descendo a árvore
  de decisões galho a galho, cada pergunta acompanhada de uma recomendação, resolvendo
  dependências entre decisões antes de avançar.

---

## 1.2 Descrição bruta do sistema (fornecida pelo usuário)

Sistema usado na **coleta de leite** para um laticínio:

- O **motorista** percorre várias localidades e coleta a produção dos produtores.
- Pode fazer um **controle de qualidade**, caso o módulo esteja habilitado e configurado
  para aquela rota.
- As **localizações** são cadastradas por um usuário **admin**, que também cadastra
  **produtores** e **motoristas** da sua companhia.
- O sistema é **multi-tenant**. Há um **super admin** que cadastra companhias e gerencia
  todos os outros usuários e funções.
- Todos os usuários podem participar de **várias companhias com papéis diferentes**.
- Todo dia o motorista pode **iniciar uma coleta**; se o admin não modificou a rota
  (ex.: excluir ou adicionar uma parada), o motorista segue a **rota padrão** associada a ele.

---

## 1.3 Esqueleto inicial entendido

- **Multi-tenant:** várias companhias isoladas no mesmo sistema.
- **Papéis:** super admin → admin da companhia → motorista.
- **Identidade compartilhada:** um usuário em várias companhias com papéis diferentes.
- **Operação diária:** iniciar coleta, seguir rota padrão salvo modificação do admin.
- **Módulo de qualidade opcional**, ligável por rota.

Este esqueleto virou a base da entrevista de arquitetura na próxima sessão.
