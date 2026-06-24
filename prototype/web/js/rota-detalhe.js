/* =================== Modelo das rotas (template) =================== */
  var ROTAS = {
    'terca-sul': {
      nome:'Rota Terça · Sul', dia:'Terça-feira', mot:'Antônio Silva',
      locs:[['Sítio Boa Vista',3],['Comunidade Pé de Serra',4],['Fazenda Santa Clara',2],['Recanto do Vale',3],['Bairro Rural Ipê',2]],
      prodsTpl:[
        {n:'Maria das Graças', l:'Sítio Boa Vista', i:'MG'},
        {n:'José Pereira', l:'Comunidade Pé de Serra', i:'JP'},
        {n:'Antônio Bezerra', l:'Comunidade Pé de Serra', i:'AB'},
        {n:'Tereza Andrade', l:'Bairro Rural Ipê', i:'TA'}
      ],
      latest:{ iso:'atual', data:'hoje', dias:0, status:'Em andamento', kind:'warn', vals:{'Maria das Graças':96,'José Pereira':88,'Antônio Bezerra':'pend','Tereza Andrade':'pend'} },
      changelog:[
        {tipo:'add', t:'Recanto do Vale foi adicionada à rota', d:'12 jun'},
        {tipo:'add', t:'Antônio Bezerra entrou em Comunidade Pé de Serra', d:'05 jun'},
        {tipo:'rem', t:'Bairro Rural Alto saiu da rota', d:'28 mai'},
        {tipo:'init', t:'Rota criada', d:'20 mai'}
      ]
    },
    'segunda-norte': {
      nome:'Rota Segunda · Norte', dia:'Segunda-feira', mot:'Carla Nunes',
      locs:[['Cristais',5],['Fazenda Boa Esperança',4],['Sítio Três Pinheiros',3],['Recanto do Vale',2],['Morro Alto',1],['Ponte Nova',1]],
      prodsTpl:[
        {n:'Maria das Graças', l:'Sítio Boa Vista', i:'MG'},
        {n:'José Pereira', l:'Comunidade Pé de Serra', i:'JP'},
        {n:'Pedro Lima', l:'Recanto do Vale', i:'PL'},
        {n:'Tereza Andrade', l:'Bairro Rural Ipê', i:'TA'}
      ],
      latest:{ iso:'atual', data:'16 jun', dias:2, status:'Finalizada', kind:'ok', vals:{'Maria das Graças':96,'José Pereira':88,'Pedro Lima':'naoreg','Tereza Andrade':74} },
      changelog:[
        {tipo:'rem', t:'Pedro Lima saiu de Recanto do Vale', d:'10 jun'},
        {tipo:'add', t:'Ponte Nova foi adicionada à rota', d:'01 jun'},
        {tipo:'init', t:'Rota criada', d:'18 mai'}
      ]
    },
    'quinta-oeste': {
      nome:'Rota Quinta · Oeste', dia:'Quinta-feira', mot:'Antônio Silva',
      locs:[['Sítio do Cedro',3],['Vila São João',4],['Fazenda Aurora',2],['Córrego Fundo',2],['Lagoa Seca',2]],
      prodsTpl:[
        {n:'Geraldo Pinto', l:'Sítio do Cedro', i:'GP'},
        {n:'Marta Souza', l:'Vila São João', i:'MS'},
        {n:'Joaquim Reis', l:'Fazenda Aurora', i:'JR'}
      ],
      latest:{ iso:'atual', data:'amanhã', dias:-1, status:'Programada', kind:'', vals:{'Geraldo Pinto':'pend','Marta Souza':'pend','Joaquim Reis':'pend'} },
      changelog:[
        {tipo:'add', t:'Lagoa Seca foi adicionada à rota', d:'08 jun'},
        {tipo:'init', t:'Rota criada', d:'22 mai'}
      ]
    },
    'sexta-leste': {
      nome:'Rota Sexta · Leste', dia:'Sexta-feira', mot:'Carla Nunes',
      locs:[['Aguanil',3],['Boa Serra',4],['Sítio Esperança',3],['Vargem Grande',2]],
      prodsTpl:[
        {n:'Sebastião Rocha', l:'Boa Serra', i:'SR'},
        {n:'João Batista', l:'Sítio Esperança', i:'JB'},
        {n:'Lúcia Ferreira', l:'Aguanil', i:'LF'}
      ],
      latest:{ iso:'atual', data:'13 jun', dias:5, status:'Reaberta', kind:'danger', vals:{'Sebastião Rocha':85,'João Batista':95,'Lúcia Ferreira':'naoreg'} },
      changelog:[
        {tipo:'add', t:'João Batista entrou em Sítio Esperança', d:'07 jun'},
        {tipo:'init', t:'Rota criada', d:'19 mai'}
      ]
    }
  };

  function param(k){ return new URLSearchParams(location.search).get(k); }
  var slug = param('rota') || 'terca-sul';
  var R = ROTAS[slug] || ROTAS['terca-sul'];

  /* coleta em tela: a mais recente, ou uma anterior (vinda do histórico via ?iso=) */
  var qIso = param('iso');
  var isLatest = !qIso || qIso === R.latest.iso;
  var inst = isLatest
    ? R.latest
    : { iso:qIso, data: param('data') || qIso, status: param('status') || 'Finalizada', kind: (param('kind') === null ? 'ok' : param('kind')), dias: parseInt(param('dias'), 10) };

  // semente determinística para os litros de coletas anteriores (exemplo)
  function seed(s){ var h = 0; for (var i=0;i<s.length;i++){ h = (h*31 + s.charCodeAt(i)) % 100000; } return h; }
  function seedVal(iso, nome){ return 60 + (seed(iso + '|' + nome) % 70); }

  // rótulo amigável da coleta (linguagem simples, sem "instância")
  function relLabel(dias, status){
    if (status === 'Programada') return 'Programada para amanhã';
    if (isNaN(dias)) return null;
    if (dias <= 0) return status === 'Em andamento' ? 'Coleta de hoje' : 'Coletado hoje';
    if (dias === 1) return 'Coletado ontem';
    return 'Coletado há ' + dias + ' dias';
  }

  R.prods = R.prodsTpl.map(function(t){
    var o = { n:t.n, l:t.l, i:t.i };
    var raw = isLatest ? R.latest.vals[t.n] : seedVal(inst.iso, t.n);
    if (raw === 'pend') o.pend = true;
    else if (raw === 'naoreg') o.naoreg = true;
    else o.v = raw;
    return o;
  });
  R.status = inst.status; R.kind = inst.kind;
  var instLabel = relLabel(inst.dias, inst.status) || inst.data;
  R.data = instLabel;

  /* =================== Render =================== */
  function avatar(i){ return '<span class="av">' + i + '</span>'; }
  function renderProds(){
    document.getElementById('prodBody').innerHTML = R.prods.map(function(p){
      var amount, acao;
      if (p.pend || p.naoreg){
        amount = '<span class="r-amount num" style="color:var(--faint)"><b class="v">—</b></span>';
        acao = 'Lançar';
      } else {
        amount = '<span class="r-amount num"><b class="v">' + p.v + '</b> <small>L</small></span>';
        acao = 'Corrigir';
      }
      var sub = p.l + (p.naoreg ? ' · não registrado' : (p.pend ? ' · aguardando' : ''));
      return '<tr class="prow" data-prod="' + p.n + '" data-val="' + (p.v || 0) + '"' + ((p.naoreg||p.pend) ? ' data-naoreg="1"' : '') + '>' +
        '<td class="cell-main" data-label="Produtor"><span class="cell-id">' + avatar(p.i) + '<span><span class="t-strong">' + p.n + '</span><span class="t-sub" style="display:block">' + sub + '</span></span></span></td>' +
        '<td data-label="Litros">' + amount + '</td>' +
        '<td data-label="Ação"><span class="row-actions"><button class="btn btn-secondary btn-sm" onclick="abrirCorr(this)">' + acao + '</button></span></td>' +
      '</tr>';
    }).join('');
  }
  function renderLocs(){
    document.getElementById('locPills').innerHTML = R.locs.map(function(l){
      return '<span class="loc-pill"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>' + l[0] + ' <span class="lp-n">· ' + l[1] + '</span></span>';
    }).join('');
    document.getElementById('locCount').textContent = R.locs.length + ' localidades';
    document.getElementById('kLocs').textContent = R.locs.length;
  }
  function renderChangelog(){
    var cl = R.changelog || [];
    var box = document.getElementById('changelog');
    if (!cl.length){ box.innerHTML = '<div class="changelog-empty">Sem alterações registradas.</div>'; return; }
    box.innerHTML = cl.map(function(c){
      return '<div class="cl-item"><span class="cl-dot ' + (c.tipo || 'add') + '"></span><div class="cl-m"><div class="cl-t">' + c.t + '</div><div class="cl-d">' + c.d + '</div></div></div>';
    }).join('');
  }
  function recalc(){
    var soma = 0, coletados = 0;
    document.querySelectorAll('#prodBody .prow').forEach(function(r){
      if (!r.dataset.naoreg){ soma += parseInt(r.dataset.val, 10) || 0; coletados++; }
    });
    var fim = (R.kind === 'ok' || R.kind === 'danger');
    document.getElementById('tot').innerHTML = soma.toLocaleString('pt-BR') + ' <small>L</small>';
    document.getElementById('kTot').innerHTML = soma.toLocaleString('pt-BR') + ' <small>L</small>';
    document.getElementById('k1lab').textContent = fim ? 'Coletado' : 'Parcial';
    document.getElementById('kTotMeta').textContent = coletados + ' de ' + R.prods.length + ' produtores com valor';
  }
  function renderBanner(){
    var b = document.getElementById('instBanner');
    if (isLatest){
      b.className = 'inst-banner';
      document.getElementById('ibT').textContent = instLabel;
      document.getElementById('ibS').innerHTML = 'Estes são os litros desta coleta. Para ver coletas de outros dias, abra as <a href="historico.html?rota=' + slug + '">coletas anteriores</a>.';
    } else {
      b.className = 'inst-banner hist';
      document.getElementById('ibIc').innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
      document.getElementById('ibT').textContent = instLabel + ' · coleta anterior';
      document.getElementById('ibS').innerHTML = 'Você está vendo uma coleta anterior desta rota. <a href="rota-detalhe.html?rota=' + slug + '">Ver a coleta mais recente</a>.';
    }
  }
  function renderHeader(){
    document.getElementById('rtDia').textContent = R.dia;
    document.getElementById('rtNome').textContent = R.nome;
    document.getElementById('rtSub').textContent = R.mot + ' · motorista';
    document.title = 'Coleta · Central — ' + R.nome;
    document.getElementById('rotaMeta').innerHTML = R.mot + ' · motorista<br>' + R.prods.length + ' produtores · ' + R.data;
    document.getElementById('kProds').textContent = R.prods.length;
    document.getElementById('dateBadge').className = 'badge ' + (R.kind || '');
    document.getElementById('dateBadge').innerHTML = '<span class="dot"></span>' + R.data;
    var ks = document.getElementById('kStatus');
    ks.textContent = R.status;
    ks.style.color = R.kind === 'ok' ? 'oklch(45% 0.12 150)' : R.kind === 'warn' ? 'oklch(48% 0.14 60)' : R.kind === 'danger' ? 'var(--danger)' : 'var(--muted)';
    document.getElementById('kStatusMeta').textContent = R.data;
    document.getElementById('edNome').value = R.nome;
    try { document.getElementById('edDia').value = R.dia; } catch(e){}
    try { document.getElementById('edMot').value = R.mot; } catch(e){}
  }

  renderHeader();
  renderActions();
  renderBanner();
  renderLocs();
  renderChangelog();
  renderProds();
  recalc();

  /* =================== Ações da rota conforme o status =================== */
  function statusColor(kind){ return kind === 'ok' ? 'oklch(45% 0.12 150)' : kind === 'warn' ? 'oklch(48% 0.14 60)' : kind === 'danger' ? 'var(--danger)' : 'var(--muted)'; }
  function renderActions(){
    var sec = '<a class="btn btn-secondary" href="historico.html?rota=' + slug + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v4l3 2"/></svg>Coletas anteriores</a>' +
      '<button class="btn btn-secondary" onclick="abrirEditar()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>Editar rota</button>';
    var prim = '';
    if (R.status === 'Em andamento' || R.status === 'Reaberta'){
      prim = '<button class="btn btn-primary" onclick="confirmarFinalizar()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>Finalizar pelo laticínio</button>';
    } else if (R.status === 'Finalizada' || R.status === 'Não enviada'){
      prim = '<button class="btn btn-primary" onclick="confirmarReabrir()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>Reabrir rota</button>';
    }
    document.getElementById('rotaActions').innerHTML = sec + prim;
  }
  function aplicarStatus(status, kind){
    R.status = status; R.kind = kind;
    var badge = document.getElementById('dateBadge');
    badge.className = 'badge ' + (kind || '');
    badge.innerHTML = '<span class="dot"></span>' + R.data;
    var ks = document.getElementById('kStatus'); ks.textContent = status; ks.style.color = statusColor(kind);
    renderActions();
  }
  var confFn = null;
  function abrirConf(titulo, lead, okLabel, fn){
    document.getElementById('confTitle').textContent = titulo;
    document.getElementById('confLead').textContent = lead;
    document.getElementById('confOk').textContent = okLabel;
    confFn = fn;
    document.getElementById('confScrim').classList.add('open');
    document.getElementById('confModal').classList.add('open');
  }
  function fecharConf(){ document.getElementById('confScrim').classList.remove('open'); document.getElementById('confModal').classList.remove('open'); confFn = null; }
  document.getElementById('confOk').addEventListener('click', function(){ if (confFn){ var f = confFn; fecharConf(); f(); } });
  function confirmarReabrir(){ abrirConf('Reabrir esta rota?', 'Reabrir libera o app do motorista para registrar e editar de novo. A rota volta para "em andamento" e fica marcada como reaberta — você pode finalizá-la outra vez depois.', 'Reabrir', function(){ aplicarStatus('Reaberta', 'warn'); window.toast('Rota reaberta · o motorista pode registrar de novo'); }); }
  function confirmarFinalizar(){ abrirConf('Finalizar pelo laticínio?', 'Finalizar fecha a rota com o que já foi coletado. O motorista não consegue mais adicionar coletas — só você pode corrigir depois. Dá para reabrir se precisar.', 'Finalizar', function(){ aplicarStatus('Finalizada', 'ok'); window.toast('Rota finalizada pelo laticínio'); }); }

  /* =================== Editar rota (modal) =================== */
  var rotuloTeste = { temperatura:'Temperatura', alizarol:'Alizarol', ph:'pH' };
  document.querySelectorAll('#edModal .loc').forEach(function(o){ o.addEventListener('click', function(){ o.classList.toggle('sel'); }); });
  document.querySelectorAll('#edModal .qtest .q-on').forEach(function(inp){
    inp.addEventListener('change', function(){ inp.closest('.qtest').classList.toggle('on', inp.checked); atualizaResumo(); });
  });
  document.querySelectorAll('#edModal .q-evid').forEach(function(seg){
    seg.querySelectorAll('button').forEach(function(b){
      b.addEventListener('click', function(){ seg.querySelectorAll('button').forEach(function(x){ x.setAttribute('aria-selected','false'); }); b.setAttribute('aria-selected','true'); });
    });
  });
  function lerConfig(){
    var cfg = {};
    document.querySelectorAll('#edModal .qtest').forEach(function(card){ cfg[card.dataset.test] = { on: card.querySelector('.q-on').checked }; });
    return cfg;
  }
  function atualizaResumo(){
    var cfg = lerConfig();
    var ativos = Object.keys(cfg).filter(function(k){ return cfg[k].on; });
    var el = document.getElementById('qsum'), txt = document.getElementById('qsumTxt');
    var pEl = document.getElementById('qsumPanel'), pTxt = document.getElementById('qsumPanelTxt');
    if(ativos.length === 0){
      el.className = 'q-summary off'; el.querySelector('svg').innerHTML = '<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/>';
      txt.textContent = 'Exame de qualidade desativado nesta rota';
      pEl.className = 'q-summary off'; pTxt.textContent = 'Exame de qualidade desativado';
    } else {
      el.className = 'q-summary act'; el.querySelector('svg').innerHTML = '<path d="M20 6 9 17l-5-5"/>';
      var nomes = ativos.map(function(k){ return rotuloTeste[k]; }).join(' · ');
      var resumo = ativos.length + (ativos.length === 1 ? ' teste' : ' testes') + ' (' + nomes + ')';
      txt.textContent = 'Formulário de qualidade ativo · ' + resumo;
      pEl.className = 'q-summary act'; pTxt.textContent = 'Ativo · ' + resumo;
    }
  }
  atualizaResumo();

  function abrirEditar(){ document.getElementById('edScrim').classList.add('open'); document.getElementById('edModal').classList.add('open'); }
  function fecharEditar(){ document.getElementById('edScrim').classList.remove('open'); document.getElementById('edModal').classList.remove('open'); }
  function salvarRota(){ lerConfig(); fecharEditar(); window.toast('Rota salva'); }

  if (param('nova')){
    document.getElementById('edTitle').textContent = 'Nova rota';
    document.getElementById('edNome').value = '';
    abrirEditar();
  }

  /* =================== Correção (modal) =================== */
  var alvo = null;
  function abrirCorr(btn){
    alvo = btn.closest('.prow');
    var nome = alvo.dataset.prod;
    document.getElementById('corrTitle').textContent = (alvo.dataset.naoreg ? 'Lançar valor — ' : 'Corrigir — ') + nome;
    var inp = document.getElementById('corrVal'); inp.value = alvo.dataset.naoreg ? '' : alvo.dataset.val;
    document.getElementById('corrScrim').classList.add('open');
    document.getElementById('corrModal').classList.add('open');
    setTimeout(function(){ inp.focus(); }, 200);
  }
  function fecharCorr(){ document.getElementById('corrScrim').classList.remove('open'); document.getElementById('corrModal').classList.remove('open'); }
  function salvarCorr(){
    if(!alvo) return;
    var n = parseInt(String(document.getElementById('corrVal').value).replace(/\D/g,''),10);
    if(isNaN(n)) n = 0;
    alvo.dataset.val = n; alvo.removeAttribute('data-naoreg');
    alvo.querySelector('.v').textContent = n;
    var amt = alvo.querySelector('.r-amount'); amt.style.color = '';
    if(!amt.querySelector('small')){ amt.innerHTML = '<b class="v">' + n + '</b> <small>L</small>'; }
    alvo.querySelector('.row-actions .btn').textContent = 'Corrigir';
    alvo.classList.add('corr');
    if(!alvo.querySelector('.corr-chip')){
      var sub = alvo.querySelector('.t-sub');
      var chip = document.createElement('span'); chip.className = 'corr-chip';
      chip.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6 9 17l-5-5"/></svg>Corrigido pelo laticínio';
      sub.after(chip);
    }
    recalc();
    fecharCorr();
    window.toast('Correção salva · ' + alvo.dataset.prod);
  }

  document.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ fecharEditar(); fecharCorr(); fecharConf(); } });
