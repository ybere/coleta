var RUNS = [
    {dias:2,  data:'16 jun', slug:'segunda-norte', rota:'Rota Segunda · Norte', mot:'Carla Nunes',   prod:16, total:1420, status:'Finalizada',  kind:'ok'},
    {dias:5,  data:'13 jun', slug:'sexta-leste',   rota:'Rota Sexta · Leste',   mot:'Carla Nunes',   prod:12, total:1305, status:'Reaberta',    kind:'danger'},
    {dias:6,  data:'12 jun', slug:'quinta-oeste',  rota:'Rota Quinta · Oeste',  mot:'Antônio Silva', prod:13, total:1180, status:'Finalizada',  kind:'ok'},
    {dias:9,  data:'09 jun', slug:'terca-sul',     rota:'Rota Terça · Sul',     mot:'Antônio Silva', prod:14, total:1260, status:'Finalizada',  kind:'ok'},
    {dias:11, data:'07 jun', slug:'sexta-leste',   rota:'Rota Sexta · Leste',   mot:'Carla Nunes',   prod:12, total:1190, status:'Finalizada',  kind:'ok'},
    {dias:13, data:'05 jun', slug:'quinta-oeste',  rota:'Rota Quinta · Oeste',  mot:'Antônio Silva', prod:13, total:1095, status:'Finalizada',  kind:'ok'},
    {dias:16, data:'02 jun', slug:'segunda-norte', rota:'Rota Segunda · Norte', mot:'Carla Nunes',   prod:16, total:1380, status:'Finalizada',  kind:'ok'},
    {dias:18, data:'31 mai', slug:'terca-sul',     rota:'Rota Terça · Sul',     mot:'Antônio Silva', prod:14, total:1240, status:'Finalizada',  kind:'ok'},
    {dias:21, data:'28 mai', slug:'quinta-oeste',  rota:'Rota Quinta · Oeste',  mot:'Marcos Teles',  prod:13, total:1120, status:'Finalizada',  kind:'ok'},
    {dias:24, data:'25 mai', slug:'sexta-leste',   rota:'Rota Sexta · Leste',   mot:'Carla Nunes',   prod:11, total:980,  status:'Não enviada', kind:'warn'},
    {dias:27, data:'22 mai', slug:'segunda-norte', rota:'Rota Segunda · Norte', mot:'Carla Nunes',   prod:16, total:1410, status:'Finalizada',  kind:'ok'},
    {dias:29, data:'20 mai', slug:'terca-sul',     rota:'Rota Terça · Sul',     mot:'Antônio Silva', prod:14, total:1205, status:'Finalizada',  kind:'ok'}
  ];

  function param(k){ return new URLSearchParams(location.search).get(k); }
  function pad(n){ return (n < 10 ? '0' : '') + n; }

  // calcula a data real de cada instância a partir de "dias atrás"
  var hoje = new Date();
  RUNS.forEach(function(r){
    var d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - r.dias);
    r._d = d;
    r.iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  });

  var modo = 'rel', periodo = 30, vis = [];

  // pré-filtra por rota se vier de uma rota específica
  var rotaQS = param('rota');
  if (rotaQS){ var selR = document.getElementById('fRota'); for (var i=0;i<selR.options.length;i++){ if (selR.options[i].value === rotaQS) selR.selectedIndex = i; } }

  // datas padrão do calendário: últimos 30 dias
  (function(){
    var to = hoje, from = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 30);
    document.getElementById('dTo').value = to.getFullYear()+'-'+pad(to.getMonth()+1)+'-'+pad(to.getDate());
    document.getElementById('dFrom').value = from.getFullYear()+'-'+pad(from.getMonth()+1)+'-'+pad(from.getDate());
  })();

  function av(slug){ return ({'terca-sul':'RS','segunda-norte':'RN','quinta-oeste':'RO','sexta-leste':'RL'})[slug] || 'RT'; }

  function noPeriodo(r){
    if (modo === 'custom'){
      var f = new Date(document.getElementById('dFrom').value + 'T00:00:00');
      var t = new Date(document.getElementById('dTo').value + 'T23:59:59');
      if (isNaN(f) || isNaN(t)) return true;
      return r._d >= f && r._d <= t;
    }
    return r.dias <= periodo;
  }

  function render(){
    var fr = document.getElementById('fRota').value;
    var fm = document.getElementById('fMot').value;
    vis = RUNS.filter(function(r){
      if (!noPeriodo(r)) return false;
      if (fr && r.slug !== fr) return false;
      if (fm && r.mot !== fm) return false;
      return true;
    });
    document.getElementById('histBody').innerHTML = vis.map(function(r, idx){
      return '<tr>' +
        '<td data-label="Data"><span class="t-strong">' + r.data + '</span></td>' +
        '<td class="cell-main" data-label="Rota"><span class="cell-id"><span class="av">' + av(r.slug) + '</span><span class="t-strong">' + r.rota + '</span></span></td>' +
        '<td data-label="Motorista">' + r.mot + '</td>' +
        '<td data-label="Produtores"><span class="num">' + r.prod + '</span></td>' +
        '<td data-label="Total"><span class="num t-strong" style="color:var(--milk-deep)">' + r.total.toLocaleString('pt-BR') + ' L</span></td>' +
        '<td data-label="Status"><span class="badge ' + r.kind + '"><span class="dot"></span>' + r.status + '</span></td>' +
        '<td data-label="Ações"><span class="row-actions" style="gap:6px">' + rowActions(r, idx) + '</span></td>' +
      '</tr>';
    }).join('');
    document.getElementById('vazio').style.display = vis.length ? 'none' : 'block';

    var total = vis.reduce(function(s,r){ return s + r.total; }, 0);
    var pend = vis.filter(function(r){ return r.kind === 'danger' || r.kind === 'warn'; }).length;
    document.getElementById('kTotal').innerHTML = total.toLocaleString('pt-BR') + ' <small>L</small>';
    document.getElementById('kTotalMeta').textContent = vis.length + (vis.length === 1 ? ' coleta' : ' coletas');
    document.getElementById('kRotas').textContent = vis.length;
    document.getElementById('kMedia').innerHTML = (vis.length ? Math.round(total / vis.length).toLocaleString('pt-BR') : '0') + ' <small>L</small>';
    document.getElementById('kPend').textContent = pend;
    document.getElementById('countBadge').textContent = vis.length + (vis.length === 1 ? ' coleta' : ' coletas');
  }

  /* ação: corrigir os valores captados nessa instância (abre no detalhe, editável) */
  function corrigir(idx){
    var r = vis[idx];
    location.href = 'rota-detalhe.html?rota=' + r.slug + '&iso=' + encodeURIComponent(r.iso) +
      '&data=' + encodeURIComponent(r.data) + '&dias=' + r.dias + '&status=' + encodeURIComponent(r.status) + '&kind=' + r.kind;
  }
  /* ação: ir para a página da rota (instância mais atual) */
  function abrirRota(slug){ location.href = 'rota-detalhe.html?rota=' + slug; }

  /* ações por linha, disponíveis conforme o status (ícones com tooltip no hover) */
  var ICO = {
    corrigir: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    reabrir:  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    finalizar:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
    abrir:    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>'
  };
  function rowActions(r, idx){
    return '<button type="button" class="iact" aria-label="Ações" aria-haspopup="menu" onclick="abrirMenu(event,' + idx + ')"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg></button>';
  }

  /* menu de ações (kebab): abre as ações disponíveis conforme o status, ícone + nome */
  function abrirMenu(ev, idx){
    ev.stopPropagation();
    var r = vis[idx];
    var acts = [{ lab:'Corrigir valores', ico:ICO.corrigir, run:function(){ corrigir(idx); } }];
    if (r.status === 'Finalizada' || r.status === 'Não enviada') acts.push({ lab:'Reabrir rota', ico:ICO.reabrir, run:function(){ pedirReabrir(idx); } });
    if (r.status === 'Em andamento' || r.status === 'Reaberta') acts.push({ lab:'Finalizar pelo laticínio', ico:ICO.finalizar, run:function(){ pedirFinalizar(idx); } });
    acts.push({ lab:'Abrir rota', ico:ICO.abrir, run:function(){ abrirRota(r.slug); } });

    var menu = document.getElementById('rowMenu');
    menu.innerHTML = '';
    acts.forEach(function(a){
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rm-item'; b.setAttribute('role', 'menuitem');
      b.innerHTML = a.ico + '<span>' + a.lab + '</span>';
      b.addEventListener('click', function(e){ e.stopPropagation(); fecharMenu(); a.run(); });
      menu.appendChild(b);
    });
    menu.classList.add('open');
    var rect = ev.currentTarget.getBoundingClientRect();
    var mw = menu.offsetWidth, mh = menu.offsetHeight;
    var left = Math.min(rect.right - mw, window.innerWidth - mw - 8); if (left < 8) left = 8;
    var top = rect.bottom + 6; if (top + mh > window.innerHeight - 8) top = rect.top - mh - 6;
    menu.style.left = left + 'px'; menu.style.top = top + 'px';
  }
  function fecharMenu(){ document.getElementById('rowMenu').classList.remove('open'); }
  document.addEventListener('click', fecharMenu);
  window.addEventListener('resize', fecharMenu);
  window.addEventListener('scroll', fecharMenu, true);

  /* confirmação genérica (reabrir / finalizar pelo laticínio) */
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
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape'){ fecharConf(); fecharMenu(); } });

  function pedirReabrir(idx){
    var r = vis[idx];
    abrirConf('Reabrir ' + r.rota + '?', 'Reabrir libera o app do motorista para registrar e editar de novo. A rota volta para "em andamento" e fica marcada como reaberta.', 'Reabrir', function(){ r.status = 'Reaberta'; r.kind = 'warn'; render(); window.toast('Rota reaberta · ' + r.rota); });
  }
  function pedirFinalizar(idx){
    var r = vis[idx];
    abrirConf('Finalizar ' + r.rota + '?', 'Finalizar fecha a rota com o que já foi coletado. O motorista não consegue mais adicionar coletas — só você pode corrigir depois.', 'Finalizar', function(){ r.status = 'Finalizada'; r.kind = 'ok'; render(); window.toast('Rota finalizada · ' + r.rota); });
  }

  /* copiar TODOS os dados da tabela (respeitando o filtro atual) */
  function copiar(txt, msg){
    var ok = msg || 'Copiado para a área de transferência';
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(function(){ window.toast(ok); }, function(){ fallbackCopy(txt, ok); });
    } else { fallbackCopy(txt, ok); }
  }
  function fallbackCopy(txt, ok){
    var ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    try { document.execCommand('copy'); window.toast(ok || 'Copiado'); } catch(e){ window.toast('Não foi possível copiar'); }
    ta.remove();
  }
  function copiarTabela(){
    if (!vis.length){ window.toast('Nada para copiar'); return; }
    var header = ['Data','Rota','Motorista','Produtores','Total (L)','Status'].join('\t');
    var linhas = vis.map(function(r){ return [r.data, r.rota, r.mot, r.prod, r.total, r.status].join('\t'); });
    copiar(header + '\n' + linhas.join('\n'), vis.length + (vis.length === 1 ? ' coleta copiada' : ' coletas copiadas'));
  }

  /* limpar todos os filtros */
  function limpar(){
    modo = 'rel'; periodo = 30;
    document.querySelectorAll('#segPeriodo button').forEach(function(x){ x.setAttribute('aria-selected', x.dataset.d === '30' ? 'true' : 'false'); });
    document.getElementById('dateRange').classList.remove('show');
    document.getElementById('fRota').value = '';
    document.getElementById('fMot').value = '';
    render();
  }

  /* período */
  document.querySelectorAll('#segPeriodo button').forEach(function(b){
    b.addEventListener('click', function(){
      document.querySelectorAll('#segPeriodo button').forEach(function(x){ x.setAttribute('aria-selected','false'); });
      b.setAttribute('aria-selected','true');
      if (b.dataset.custom){ modo = 'custom'; document.getElementById('dateRange').classList.add('show'); }
      else { modo = 'rel'; periodo = parseInt(b.dataset.d, 10); document.getElementById('dateRange').classList.remove('show'); }
      render();
    });
  });
  document.getElementById('dFrom').addEventListener('change', render);
  document.getElementById('dTo').addEventListener('change', render);
  document.getElementById('fRota').addEventListener('change', render);
  document.getElementById('fMot').addEventListener('change', render);
  render();
