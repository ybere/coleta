/* =====================================================================
   Percursos das rotas — dado compartilhado do painel (visão de operação)
   ---------------------------------------------------------------------
   Espelha o que a API entregaria por rota em andamento/fechada:
   - trail: posições capturadas por heartbeat (coordenadas esquemáticas 0–100 / 0–70)
   - stops: paradas em ORDEM REAL de visita (hora de chegada, litros ali, X/Y produtores)
   - driver: última posição conhecida do motorista
   - ritmoBase: média histórica de minutos entre paradas (série da própria rota).
     O "ritmo" exibido compara a média atual contra esta base — calculado em painel-web.js.
   - entrega: confirmação OPCIONAL de que o leite chegou ao laticínio (F14), separada
     da finalização e do envio (sync).
   ===================================================================== */
window.PERCURSOS = {

  'rota-sul': {
    rota: 'Rota Terça · Sul', motorista: 'Antônio Silva', ini: 'AS', cor: 'var(--brand)',
    status: 'andamento', updatedMin: 4, ritmoBase: 38,
    driver: { x: 38, y: 46 },
    trail: [ {x:14,y:58}, {x:21,y:55}, {x:27,y:51}, {x:33,y:48}, {x:38,y:46} ],
    stops: [
      { loc:'Sítio Boa Vista',         x:14, y:58, arr:'06:08', litros:312, prods:[3,3], status:'done' },
      { loc:'Comunidade Pé de Serra',  x:38, y:46, arr:'06:42', litros:96,  prods:[1,4], status:'current' },
      { loc:'Fazenda Santa Clara',     x:58, y:34,                          prods:[0,2], status:'todo' },
      { loc:'Recanto do Vale',         x:74, y:42,                          prods:[0,3], status:'todo' },
      { loc:'Bairro Rural Ipê',        x:88, y:22,                          prods:[0,2], status:'todo' }
    ]
  },

  'rota-norte': {
    rota: 'Rota Segunda · Norte', motorista: 'Carla Nunes', ini: 'CN', cor: 'oklch(55% 0.13 250)',
    status: 'finalizada', updatedMin: 0, ritmoBase: 36,
    entrega: { status: 'entregue' },
    driver: { x: 88, y: 40 },
    trail: [ {x:12,y:56},{x:20,y:50},{x:28,y:42},{x:36,y:46},{x:44,y:50},{x:52,y:43},{x:60,y:36},{x:68,y:31},{x:76,y:26},{x:82,y:33},{x:88,y:40} ],
    stops: [
      { loc:'Cristais',              x:12, y:56, arr:'05:40', litros:480, prods:[5,5], status:'done' },
      { loc:'Fazenda Boa Esperança', x:28, y:42, arr:'06:18', litros:360, prods:[4,4], status:'done' },
      { loc:'Sítio Três Pinheiros',  x:44, y:50, arr:'06:55', litros:260, prods:[3,3], status:'done' },
      { loc:'Recanto do Vale',       x:60, y:36, arr:'07:30', litros:170, prods:[2,2], status:'done' },
      { loc:'Morro Alto',            x:76, y:26, arr:'08:02', litros:80,  prods:[1,1], status:'done' },
      { loc:'Ponte Nova',            x:88, y:40, arr:'08:35', litros:70,  prods:[1,1], status:'done' }
    ]
  },

  'rota-sexta-leste': {
    rota: 'Rota Sexta · Leste', motorista: 'Carla Nunes', ini: 'CN', cor: 'oklch(55% 0.13 250)',
    status: 'reaberta', updatedMin: 0, ritmoBase: 40,
    entrega: { status: 'pendente' },
    driver: { x: 78, y: 30 },
    trail: [ {x:16,y:52},{x:24,y:46},{x:34,y:38},{x:44,y:43},{x:56,y:46},{x:68,y:38},{x:78,y:30} ],
    stops: [
      { loc:'Aguanil',         x:16, y:52, arr:'05:50', litros:330, prods:[3,3], status:'done' },
      { loc:'Boa Serra',       x:34, y:38, arr:'06:30', litros:470, prods:[4,4], status:'done' },
      { loc:'Sítio Esperança', x:56, y:46, arr:'07:08', litros:320, prods:[3,3], status:'done' },
      { loc:'Vargem Grande',   x:78, y:30, arr:'07:44', litros:185, prods:[2,2], status:'done' }
    ]
  }

};
