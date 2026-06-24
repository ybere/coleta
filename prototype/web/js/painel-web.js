/* ===================== Finalizar rota pelo laticínio ===================== */
var _slugFinal = null;
function abrirFinal(slug){
  _slugFinal = slug || 'rota-sul';
  document.getElementById('finScrim').classList.add('open');
  document.getElementById('finModal').classList.add('open');
}
function fecharFinal(){
  document.getElementById('finScrim').classList.remove('open');
  document.getElementById('finModal').classList.remove('open');
}
function confirmarFinalAdmin(){
  fecharFinal();
  if (window.PERCURSOS && _slugFinal && window.PERCURSOS[_slugFinal]){
    window.PERCURSOS[_slugFinal].status = 'finalizada';
    window.PERCURSOS[_slugFinal].updatedMin = 0;
  }
  if (window.renderPainel) window.renderPainel();
  window.toast('Rota finalizada pelo laticínio');
}

/* ===================== Painel: widgets + Rotas hoje + mapa de motoristas ===================== */
(function(){
  var P = window.PERCURSOS || {};
  var ORDER = ['rota-sul','rota-norte','rota-sexta-leste'];
  // slug do percurso -> slug usado em rota-detalhe.html
  var DETALHE = { 'rota-sul':'terca-sul', 'rota-norte':'segunda-norte', 'rota-sexta-leste':'sexta-leste' };

  function toMin(t){ var a=t.split(':'); return (+a[0])*60 + (+a[1]); }
  function fmt(n){ return n.toLocaleString('pt-BR'); }
  function setHTML(id, v){ var el=document.getElementById(id); if(el) el.innerHTML=v; }

  // Ritmo = média de minutos entre paradas vs. base histórica da rota (série da API)
  function ritmo(p){
    var arrs = p.stops.filter(function(s){ return s.arr; }).map(function(s){ return toMin(s.arr); });
    if (arrs.length < 2) return { ok:true, label:'—', medio:null };
    var gaps=0; for (var i=1;i<arrs.length;i++) gaps += arrs[i]-arrs[i-1];
    var medio = Math.round(gaps/(arrs.length-1));
    var diff = medio - p.ritmoBase;
    if (diff <= 6) return { ok:true,  label:'No horário', medio:medio, base:p.ritmoBase };
    return            { ok:false, label:'+'+diff+' min/parada', medio:medio, base:p.ritmoBase };
  }

  function stats(p){
    var litros=0, pdone=0, ptot=0, parada=0, conc=0;
    p.stops.forEach(function(s,idx){
      ptot += s.prods ? s.prods[1] : 0;
      if (s.status==='done'){ litros += s.litros||0; pdone += s.prods[0]; conc++; }
      else if (s.status==='current'){ litros += s.litros||0; pdone += s.prods[0]; parada = idx+1; }
    });
    return { litros:litros, pdone:pdone, ptot:ptot, parada: parada||conc, totParadas:p.stops.length };
  }

  function ultimaHora(p){ var t=null; p.stops.forEach(function(s){ if(s.arr) t=s.arr; }); return t; }
  function statusInfo(p){
    if (p.status==='andamento') return { cls:'warn',   lab:'Em andamento' };
    if (p.status==='reaberta')  return { cls:'danger', lab:'Reaberta' };
    return { cls:'ok', lab:'Finalizada' };
  }
  function atualizado(p){
    if (p.status==='andamento') return 'há '+p.updatedMin+' min';
    return ultimaHora(p) || '—';
  }

  /* ---------- Widgets de resumo (Leite / Produtores) ---------- */
  function renderWidgets(){
    var litros=0, entregue=0, pdone=0, ptot=0;
    ORDER.forEach(function(slug){
      var p=P[slug]; if(!p) return; var s=stats(p);
      litros+=s.litros; pdone+=s.pdone; ptot+=s.ptot;
      if (p.entrega && p.entrega.status==='entregue') entregue+=s.litros;
    });
    setHTML('wLeiteColetado', fmt(litros)+' <small>L</small>');
    setHTML('wLeiteEntregue', fmt(entregue)+' <small>L</small>');
    setHTML('wLeiteEstimado', fmt(3700)+' <small>L</small>');
    setHTML('wProdColetados', String(pdone));
    setHTML('wProdEstimados', String(ptot));
    setHTML('wProdZerados', '1');
    // Pendências — espelha as abas de pendencias.html (Conflitos · Avulsas/Fora de rota)
    setHTML('wPendConf', '3');
    setHTML('wPendAv', '3');
  }

  function renderSub(){
    var em=0, fin=0, re=0;
    ORDER.forEach(function(slug){ var p=P[slug]; if(!p) return;
      if (p.status==='andamento') em++; else if (p.status==='reaberta') re++; else fin++; });
    var parts=[ORDER.length+' rotas'];
    if (em)  parts.push(em+' em campo');
    if (fin) parts.push(fin+' finalizada'+(fin>1?'s':''));
    if (re)  parts.push(re+' reaberta'+(re>1?'s':''));
    var el=document.getElementById('phSub'); if(el) el.textContent='Resumo da operação de hoje · '+parts.join(' · ');
  }

  /* ---------- Ícones das ações ---------- */
  var ICO = {
    percurso: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    detalhe:  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>',
    finalizar:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
    reabrir:  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    entrega:  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="11" rx="2"/><path d="m8 12 2.5 2.5L16 9"/></svg>'
  };

  /* ---------- Tabela "Rotas hoje" (todas as rotas, qualquer status) ---------- */
  function linha(slug){
    var p=P[slug]; if(!p) return '';
    var s=stats(p), r=ritmo(p), st=statusInfo(p);
    var pct = s.ptot ? Math.round(s.pdone/s.ptot*100) : 0;
    var ritmoCell = (p.status==='andamento')
      ? '<span class="badge '+(r.ok?'ok':'warn')+'" title="média '+r.medio+' min/parada · base '+r.base+' min"><span class="dot"></span>'+r.label+'</span>'
      : '<span class="badge"><span class="dot"></span>concluída</span>';
    return '<tr>'
      + '<td class="cell-main" data-label="Rota"><span class="t-strong">'+p.rota+'</span></td>'
      + '<td data-label="Motorista"><span class="cell-id"><span class="pp" style="background:'+p.cor+'">'+p.ini+'</span>'+p.motorista+'</span></td>'
      + '<td data-label="Progresso"><span class="prog"><span class="bar"><i style="width:'+pct+'%"></i></span><span class="pv num">'+s.pdone+'/'+s.ptot+'</span></span></td>'
      + '<td data-label="Ritmo">'+ritmoCell+'</td>'
      + '<td data-label="Status"><span class="badge '+st.cls+'"><span class="dot"></span>'+st.lab+'</span></td>'
      + '<td data-label="Atualizado"><span class="cell-time">'+atualizado(p)+'</span></td>'
      + '<td data-label="Ações" class="cell-act"><button type="button" class="iact" aria-label="Ações da rota" aria-haspopup="menu" onclick="abrirMenuRota(event,\''+slug+'\')"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg></button></td>'
      + '</tr>';
  }
  function renderTabela(){
    var body=document.getElementById('rotasHojeBody'); if(body) body.innerHTML = ORDER.map(linha).join('');
  }

  /* ---------- Menu de ações por rota (kebab) — ações conforme o status ---------- */
  window.abrirMenuRota = function(ev, slug){
    ev.stopPropagation();
    var p=P[slug]; if(!p) return;
    var acts=[{ lab:'Ver percurso', ico:ICO.percurso, run:function(){ window.abrirPercurso(slug); } }];
    if (p.status==='andamento' || p.status==='reaberta'){
      acts.push({ lab:'Finalizar pelo laticínio', ico:ICO.finalizar, run:function(){
        if (slug==='rota-sul') abrirFinal(slug); else window.toast('Rota finalizada pelo laticínio (protótipo)'); } });
    }
    if (p.status==='finalizada'){
      acts.push({ lab:'Reabrir rota', ico:ICO.reabrir, run:function(){ window.toast('Rota reaberta (protótipo)'); } });
    }
    if (p.entrega && p.entrega.status==='pendente'){
      acts.push({ lab:'Confirmar entrega no laticínio', ico:ICO.entrega, run:function(){ window.toast('Entrega confirmada (protótipo)'); } });
    }
    acts.push({ lab:'Abrir detalhe da rota', ico:ICO.detalhe, run:function(){ location.href='rota-detalhe.html?rota='+(DETALHE[slug]||'terca-sul'); } });
    montarMenu(ev, acts);
  };
  function montarMenu(ev, acts){
    var menu=document.getElementById('rowMenu'); if(!menu) return;
    menu.innerHTML='';
    acts.forEach(function(a){
      var b=document.createElement('button');
      b.type='button'; b.className='rm-item'+(a.danger?' danger':''); b.setAttribute('role','menuitem');
      b.innerHTML=a.ico+'<span>'+a.lab+'</span>';
      b.addEventListener('click', function(e){ e.stopPropagation(); fecharMenu(); a.run(); });
      menu.appendChild(b);
    });
    menu.classList.add('open');
    var rect=ev.currentTarget.getBoundingClientRect(), mw=menu.offsetWidth, mh=menu.offsetHeight;
    var left=Math.min(rect.right-mw, window.innerWidth-mw-8); if(left<8) left=8;
    var top=rect.bottom+6; if(top+mh>window.innerHeight-8) top=rect.top-mh-6;
    menu.style.left=left+'px'; menu.style.top=top+'px';
  }
  function fecharMenu(){ var m=document.getElementById('rowMenu'); if(m) m.classList.remove('open'); }
  document.addEventListener('click', fecharMenu);
  window.addEventListener('resize', fecharMenu);
  window.addEventListener('scroll', fecharMenu, true);

  /* ---------- Popup "Ver no mapa": todos os motoristas ao mesmo tempo ---------- */
  var cardEl=null;
  function renderAllMap(){
    var pins = ORDER.map(function(slug){ var p=P[slug]; if(!p||!p.driver) return '';
      var live = p.status==='andamento';
      return '<g class="am-pin '+(live?'live':'done')+'" data-slug="'+slug+'" tabindex="0" role="button" aria-label="'+p.motorista+' · '+p.rota+'">'
        + (live ? '<circle class="am-halo" cx="'+p.driver.x+'" cy="'+p.driver.y+'" r="7" fill="'+p.cor+'"/>' : '')
        + '<circle class="am-ring" cx="'+p.driver.x+'" cy="'+p.driver.y+'" r="5.4"/>'
        + '<circle cx="'+p.driver.x+'" cy="'+p.driver.y+'" r="4.4" fill="'+p.cor+'"/>'
        + '<text x="'+p.driver.x+'" y="'+p.driver.y+'" font-size="3.4">'+p.ini+'</text>'
        + '</g>';
    }).join('');
    var box=document.getElementById('allMap');
    box.innerHTML='<svg viewBox="0 0 100 70" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Mapa com a última posição informada de cada motorista">'+pins+'</svg>';
    cardEl=document.createElement('div'); cardEl.className='allmap-card'; cardEl.id='allMapCard'; cardEl.hidden=true; box.appendChild(cardEl);
    box.querySelectorAll('.am-pin').forEach(function(g){
      g.addEventListener('mouseenter', function(){ mostrarCard(g.dataset.slug, g); });
      g.addEventListener('mousemove',  function(e){ seguirCard(e); });
      g.addEventListener('mouseleave', esconderCard);
      g.addEventListener('focus', function(){ mostrarCard(g.dataset.slug, g); });
      g.addEventListener('blur', esconderCard);
    });
  }
  function cardHTML(slug){
    var p=P[slug], s=stats(p), r=ritmo(p), st=statusInfo(p);
    var ritmoTxt = p.status==='andamento' ? r.label : 'concluída';
    return '<div class="amc-h"><span class="pp" style="background:'+p.cor+'">'+p.ini+'</span>'
      + '<div class="amc-m"><span class="amc-t">'+p.motorista+'</span><span class="amc-s">'+p.rota+'</span></div></div>'
      + '<div class="amc-row"><span class="amc-k">Progresso</span><span class="amc-v num">'+s.pdone+'/'+s.ptot+' produtores</span></div>'
      + '<div class="amc-row"><span class="amc-k">Coletado</span><span class="amc-v num">'+fmt(s.litros)+' L</span></div>'
      + '<div class="amc-row"><span class="amc-k">Ritmo</span><span class="amc-v">'+ritmoTxt+'</span></div>'
      + '<div class="amc-row"><span class="amc-k">Atualizado</span><span class="amc-v">'+atualizado(p)+'</span></div>'
      + '<div class="amc-badges"><span class="badge '+st.cls+'"><span class="dot"></span>'+st.lab+'</span></div>';
  }
  function mostrarCard(slug, g){
    if(!cardEl) return;
    cardEl.innerHTML=cardHTML(slug); cardEl.hidden=false;
    var cont=document.getElementById('allMap'), cr=cont.getBoundingClientRect(), pr=g.getBoundingClientRect();
    placeCard(pr.left-cr.left+pr.width/2+10, pr.top-cr.top);
  }
  function seguirCard(e){
    var cont=document.getElementById('allMap'), cr=cont.getBoundingClientRect();
    placeCard(e.clientX-cr.left+14, e.clientY-cr.top+14);
  }
  function placeCard(x,y){
    if(!cardEl) return;
    var cont=document.getElementById('allMap'), cw=cardEl.offsetWidth, ch=cardEl.offsetHeight;
    if(x+cw>cont.clientWidth-8) x=cont.clientWidth-cw-8; if(x<8) x=8;
    if(y+ch>cont.clientHeight-8) y=cont.clientHeight-ch-8; if(y<8) y=8;
    cardEl.style.left=x+'px'; cardEl.style.top=y+'px';
  }
  function esconderCard(){ if(cardEl) cardEl.hidden=true; }

  window.abrirMapaTodos = function(){
    renderAllMap();
    document.getElementById('mapScrim').classList.add('open');
    document.getElementById('mapModal').classList.add('open');
  };
  window.fecharMapaTodos = function(){
    esconderCard();
    document.getElementById('mapScrim').classList.remove('open');
    document.getElementById('mapModal').classList.remove('open');
  };

  /* ---------- Render geral (reaproveitado quando o estado muda) ---------- */
  window.renderPainel = function(){
    renderWidgets(); renderSub(); renderTabela();
  };

  /* ===================== Percurso (linha do tempo + mapa) ===================== */
  function renderMapa(p){
    var planned = p.stops.filter(function(s){ return s.x!=null; }).map(function(s){ return s.x+','+s.y; }).join(' ');
    var trail   = p.trail.map(function(t){ return t.x+','+t.y; }).join(' ');
    var svg = '<svg viewBox="0 0 100 70" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Mapa do percurso">';
    svg += '<polyline class="pc-planned" points="'+planned+'" />';
    svg += '<polyline class="pc-trail" points="'+trail+'" />';
    p.stops.forEach(function(s,i){
      if (s.x==null) return;
      svg += '<g class="pc-pin '+s.status+'" data-i="'+i+'" tabindex="0" role="button" aria-label="'+s.loc+'">'
          +  '<circle class="pc-halo" cx="'+s.x+'" cy="'+s.y+'" r="5.2"/>'
          +  '<circle class="pc-dot"  cx="'+s.x+'" cy="'+s.y+'" r="2.7"/>'
          +  '</g>';
    });
    if (p.driver && p.status==='andamento'){
      svg += '<g class="pc-driver"><circle class="pc-dhalo" cx="'+p.driver.x+'" cy="'+p.driver.y+'" r="6"/>'
          +  '<circle class="pc-ddot" cx="'+p.driver.x+'" cy="'+p.driver.y+'" r="3.1"/></g>';
    }
    svg += '</svg>';
    document.getElementById('pcMap').innerHTML = svg;
  }
  function chip(s){
    if (s.status==='done')    return '<span class="badge ok"><span class="dot"></span>Concluída</span>';
    if (s.status==='current') return '<span class="badge warn"><span class="dot"></span>Em andamento</span>';
    return '<span class="badge">A visitar</span>';
  }
  function renderTimeline(p){
    var html = p.stops.map(function(s,i){
      var litros = (s.status==='todo')
        ? '<span class="pc-faint">aguardando</span>'
        : '<b class="num">'+(s.litros||0)+'</b> L';
      var prods = s.prods ? (s.prods[0]+'/'+s.prods[1]+' produtores') : '';
      return '<button type="button" class="pc-step '+s.status+'" data-i="'+i+'">'
        + '<span class="pc-time">'+(s.arr||'—')+'</span>'
        + '<span class="pc-node"></span>'
        + '<span class="pc-body"><span class="pc-loc">'+s.loc+'</span>'
        + '<span class="pc-meta">'+litros+' · '+prods+'</span></span>'
        + chip(s)
        + '</button>';
    }).join('');
    document.getElementById('pcTimeline').innerHTML = html;
  }
  function selecionar(i){
    document.querySelectorAll('#pcTimeline .pc-step, #pcMap .pc-pin').forEach(function(el){
      el.classList.toggle('sel', +el.dataset.i === i);
    });
    var step = document.querySelector('#pcTimeline .pc-step[data-i="'+i+'"]');
    if (step){
      var wrap = document.getElementById('pcTimeline');
      wrap.scrollTop = step.offsetTop - wrap.clientHeight/2 + step.clientHeight/2;
    }
  }
  function kpi(v, l, tone){
    return '<div class="pc-kpi'+(tone?' '+tone:'')+'"><div class="pk-v num">'+v+'</div><div class="pk-l">'+l+'</div></div>';
  }
  function cabecalho(p){
    var s = stats(p), r = ritmo(p);
    document.getElementById('pcAv').textContent = p.ini;
    document.getElementById('pcAv').style.background = p.cor;
    document.getElementById('pcTitle').textContent = 'Percurso · ' + p.rota;
    document.getElementById('pcSub').textContent = p.motorista + ' · motorista';

    var badges = '';
    if (p.status==='andamento')      badges += '<span class="badge warn pc-live"><span class="dot"></span>ao vivo · há '+p.updatedMin+' min</span>';
    else if (p.status==='reaberta')  badges += '<span class="badge danger"><span class="dot"></span>reaberta</span>';
    else                             badges += '<span class="badge ok"><span class="dot"></span>finalizada</span>';
    if (p.entrega){
      badges += (p.entrega.status==='entregue')
        ? '<span class="badge milk">Entregue</span>'
        : '<span class="badge warn">Entrega pendente</span>';
    }
    document.getElementById('pcBadges').innerHTML = badges;

    document.getElementById('pcKpis').innerHTML =
        kpi(s.litros.toLocaleString('pt-BR'), 'L coletados', 'milk')
      + kpi(s.pdone+'/'+s.ptot, 'produtores')
      + kpi('Parada '+s.parada, 'de '+s.totParadas)
      + kpi(r.label, r.medio ? 'média '+r.medio+' min · base '+r.base+' min' : 'ritmo entre paradas', r.ok?'ok':'warn');

    document.getElementById('pcFootNote').textContent = p.status==='andamento'
      ? 'Posições capturadas por heartbeat enquanto o app do motorista está aberto.'
      : 'Percurso registrado durante a coleta. Litros são os valores desta coleta.';
    document.getElementById('pcDetalhe').setAttribute('href', 'rota-detalhe.html?rota=' + (DETALHE[slugAtual]||'terca-sul'));
  }

  var slugAtual = null;
  window.abrirPercurso = function(slug){
    var p = P[slug]; if (!p) return;
    slugAtual = slug;
    cabecalho(p);
    renderMapa(p);
    renderTimeline(p);
    var idx = p.stops.findIndex(function(s){ return s.status==='current'; });
    if (idx < 0){ for (var i=p.stops.length-1;i>=0;i--){ if (p.stops[i].status==='done'){ idx=i; break; } } }
    if (idx >= 0) selecionar(idx);

    document.getElementById('pcMap').querySelectorAll('.pc-pin').forEach(function(g){
      g.addEventListener('click', function(){ selecionar(+g.dataset.i); });
      g.addEventListener('keydown', function(e){ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); selecionar(+g.dataset.i); } });
    });
    document.getElementById('pcTimeline').querySelectorAll('.pc-step').forEach(function(b){
      b.addEventListener('click', function(){ selecionar(+b.dataset.i); });
    });

    document.getElementById('pcScrim').classList.add('open');
    document.getElementById('pcModal').classList.add('open');
  };
  window.fecharPercurso = function(){
    document.getElementById('pcScrim').classList.remove('open');
    document.getElementById('pcModal').classList.remove('open');
  };

  document.addEventListener('keydown', function(e){ if (e.key==='Escape'){ fecharPercurso(); fecharFinal(); window.fecharMapaTodos(); fecharMenu(); } });

  /* ---------- bootstrap ---------- */
  window.renderPainel();
})();
