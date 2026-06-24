/* ---------------- Abas ---------------- */
  function mostrar(t){
    var conf = t==='conf';
    document.getElementById('secConf').hidden = !conf;
    document.getElementById('secAv').hidden = conf;
    document.getElementById('tabConf').setAttribute('aria-selected', conf);
    document.getElementById('tabAv').setAttribute('aria-selected', !conf);
    fecharMenu();
  }

  /* ---------------- Conflitos: seleção por produtor (N medições + valor do laticínio) ---------------- */
  document.querySelectorAll('[data-conf]').forEach(function(card){
    card.querySelectorAll('.pick').forEach(function(p){
      p.addEventListener('click', function(){
        card.querySelectorAll('.pick').forEach(function(x){ x.classList.remove('sel'); x.setAttribute('aria-checked','false'); x.tabIndex = -1; });
        p.classList.add('sel'); p.setAttribute('aria-checked','true'); p.tabIndex = 0;
        if (p.hasAttribute('data-admin')){ var inp = p.querySelector('input'); if (inp) inp.focus(); }
      });
    });
    // só dígitos no campo do laticínio (litros inteiros) — e selecionar o cartão ao digitar
    var adminInp = card.querySelector('.pick-admin input');
    if (adminInp){
      adminInp.addEventListener('input', function(){ this.value = this.value.replace(/\D/g,''); });
      adminInp.addEventListener('focus', function(){ this.closest('.pick').click(); });
    }
  });

  function resolverConflito(btn, dia){
    var grupo = btn.closest('.daygroup');
    // valida: se o cartão usa o valor do laticínio, exige um número
    var faltou = false;
    grupo.querySelectorAll('[data-conf]').forEach(function(card){
      var adminPick = card.querySelector('.pick-admin');
      if (adminPick && adminPick.classList.contains('sel')){
        var v = adminPick.querySelector('input').value.trim();
        if (!v){ faltou = true; adminPick.querySelector('input').focus(); }
      }
    });
    if (faltou){ window.toast('Informe o valor do laticínio antes de confirmar'); return; }
    grupo.style.transition = 'opacity .25s, transform .25s';
    grupo.style.opacity = '0'; grupo.style.transform = 'translateY(-6px)';
    setTimeout(function(){ grupo.remove(); atualizarConflitos(); }, 240);
    window.toast('Conflitos de ' + dia + ' resolvidos · valores gravados');
  }

  function atualizarConflitos(){
    var n = document.querySelectorAll('#secConf [data-conf]').length;
    document.getElementById('tabConf').textContent = 'Conflitos · ' + n;
    if (!n){
      var sec = document.getElementById('secConf');
      if (!document.getElementById('confVazio')){
        sec.insertAdjacentHTML('beforeend',
          '<div class="empty" id="confVazio"><div class="ei"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>Sem conflitos em aberto. Tudo conciliado.</div>');
      }
    }
    atualizarBadge();
  }

  /* ---------------- Avulsas: tabela + menu kebab ---------------- */
  var AV = [
    {data:'16 jun', hora:'10:42', litros:120, mot:'Antônio Silva', rota:'Rota Terça · Sul',   local:'Comunidade Pé de Serra'},
    {data:'14 jun', hora:'07:18', litros:85,  mot:'Carla Nunes',   rota:'Rota Sexta · Leste', local:'Sítio Boa Vista'},
    {data:'12 jun', hora:'16:05', litros:60,  mot:'Marcos Teles',  rota:'Rota Segunda · Norte', local:'Estrada do Riacho'}
  ];
  var avAlvo = null; // índice em revisão no modal

  function renderAv(){
    var body = document.getElementById('avBody');
    body.innerHTML = AV.map(function(a, idx){
      return '<tr>' +
        '<td data-label="Data"><span class="t-strong">' + a.data + '</span><div class="t-sub">' + a.hora + '</div></td>' +
        '<td class="cell-main" data-label="Coleta"><span class="num t-strong" style="color:var(--milk-deep);font-size:15px">' + a.litros + ' L</span></td>' +
        '<td data-label="Motorista">' + a.mot + '<div class="t-sub">' + a.rota + '</div></td>' +
        '<td data-label="Local aproximado">' + a.local + '</td>' +
        '<td data-label="Ações"><span class="row-actions">' +
          '<button type="button" class="iact" aria-label="Ações" aria-haspopup="menu" onclick="abrirMenu(event,' + idx + ')"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg></button>' +
        '</span></td>' +
      '</tr>';
    }).join('');
    document.getElementById('avVazio').style.display = AV.length ? 'none' : 'block';
    document.getElementById('tabAv').textContent = 'Avulsas · ' + AV.length;
    var litros = AV.reduce(function(s,a){ return s + a.litros; }, 0);
    document.getElementById('avBadge').innerHTML = '<span class="dot"></span>' + AV.length + (AV.length === 1 ? ' coleta · ' : ' coletas · ') + litros + ' L fora do total';
    atualizarBadge();
  }

  var ICO = {
    vincular:  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>',
    criar:     '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>',
    descartar: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>'
  };

  function abrirMenu(ev, idx){
    ev.stopPropagation();
    var acts = [
      { lab:'Vincular a produtor', ico:ICO.vincular,  run:function(){ abrirVincular(idx); } },
      { lab:'Criar produtor e vincular', ico:ICO.criar, run:function(){ abrirCriar(idx); } },
      { lab:'Descartar', ico:ICO.descartar, danger:true, run:function(){ var a = AV[idx]; AV.splice(idx,1); renderAv(); window.toast('Coleta avulsa descartada · ' + a.litros + ' L'); } }
    ];
    var menu = document.getElementById('rowMenu');
    menu.innerHTML = '';
    acts.forEach(function(a){
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rm-item' + (a.danger ? ' danger' : ''); b.setAttribute('role','menuitem');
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
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape'){ fecharMenu(); fecharVincular(); fecharCriar(); } });

  /* ---------------- Modal de vínculo (selecionar entre todos os produtores) ---------------- */
  var PRODUTORES = [
    {nome:'José Pereira',     loc:'Comunidade Pé de Serra'},
    {nome:'Antônio Bezerra',  loc:'Comunidade Pé de Serra'},
    {nome:'Cícero Ramos',     loc:'Comunidade Pé de Serra'},
    {nome:'Sebastião Alves',  loc:'Comunidade Pé de Serra'},
    {nome:'João Mendes',      loc:'Sítio Três Lagoas'},
    {nome:'Benedita Rocha',   loc:'Sítio Três Lagoas'},
    {nome:'Dona Lúcia',       loc:'Sítio Três Lagoas'},
    {nome:'Maria do Carmo',   loc:'Sítio Boa Vista'},
    {nome:'Raimundo Nonato',  loc:'Sítio Boa Vista'},
    {nome:'Manuel Teixeira',  loc:'Sítio Boa Vista'},
    {nome:'Francisca Lima',   loc:'Estrada do Riacho'},
    {nome:'Geraldo Souza',    loc:'Estrada do Riacho'},
    {nome:'Aparecida Gomes',  loc:'Estrada do Riacho'}
  ];
  var prodSel = null; // produtor escolhido no modal

  function popularProdutores(q){
    q = (q || '').trim().toLowerCase();
    var lista = document.getElementById('vinLista');
    var itens = PRODUTORES.filter(function(p){ return !q || (p.nome + ' ' + p.loc).toLowerCase().indexOf(q) > -1; });
    if (!itens.length){ lista.innerHTML = '<div class="prod-empty">Nenhum produtor encontrado. Use “Criar produtor e vincular”.</div>'; return; }
    lista.innerHTML = itens.map(function(p){
      var sel = (prodSel === p.nome) ? ' sel' : '';
      return '<button type="button" class="prod-item' + sel + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" onclick="escolherProdutor(this,\'' + p.nome.replace(/'/g, "\\'") + '\')"><span>' + p.nome + '</span><span class="pi-loc">' + p.loc + '</span></button>';
    }).join('');
  }
  function filtrarProdutores(){ popularProdutores(document.getElementById('vinBusca').value); }
  function escolherProdutor(el, nome){
    prodSel = nome;
    var lista = document.getElementById('vinLista');
    lista.querySelectorAll('.prod-item').forEach(function(x){ x.classList.remove('sel'); x.setAttribute('aria-selected','false'); });
    el.classList.add('sel'); el.setAttribute('aria-selected','true');
  }

  function abrirVincular(idx){
    avAlvo = idx; prodSel = null;
    var a = AV[idx];
    document.getElementById('vinTitle').textContent = 'Vincular ' + a.litros + ' L a um produtor';
    document.getElementById('vinLead').textContent = 'Coleta de ' + a.mot + ' em ' + a.data + ', perto de ' + a.local + '. Ao vincular, passa a contar no total.';
    document.getElementById('vinBusca').value = '';
    popularProdutores('');
    document.getElementById('vinScrim').classList.add('open');
    document.getElementById('vinModal').classList.add('open');
    setTimeout(function(){ document.getElementById('vinBusca').focus(); }, 30);
  }
  function fecharVincular(){ document.getElementById('vinScrim').classList.remove('open'); document.getElementById('vinModal').classList.remove('open'); avAlvo = null; prodSel = null; }
  function confirmarVincular(){
    if (avAlvo === null) { fecharVincular(); return; }
    if (!prodSel){ window.toast('Escolha um produtor para vincular'); return; }
    var a = AV[avAlvo], nome = prodSel; AV.splice(avAlvo, 1);
    fecharVincular(); renderAv();
    window.toast('Coleta vinculada a ' + nome + ' · ' + a.litros + ' L');
  }

  /* ---------------- Modal: criar produtor e vincular ---------------- */
  function abrirCriar(idx){
    avAlvo = idx;
    var a = AV[idx];
    document.getElementById('criarTitle').textContent = 'Criar produtor e vincular ' + a.litros + ' L';
    document.getElementById('criarLead').textContent = 'Coleta de ' + a.mot + ' em ' + a.data + ', perto de ' + a.local + '. Cadastre o produtor para vincular.';
    document.getElementById('criarNome').value = '';
    document.getElementById('criarTel').value = '';
    document.getElementById('criarAtivo').checked = true;
    // pré-seleciona a localidade da coleta avulsa quando ela existe na lista
    var sel = document.getElementById('criarLoc'); sel.selectedIndex = 0;
    for (var i = 0; i < sel.options.length; i++){ if (sel.options[i].text === a.local){ sel.selectedIndex = i; break; } }
    document.getElementById('criarScrim').classList.add('open');
    document.getElementById('criarModal').classList.add('open');
    setTimeout(function(){ document.getElementById('criarNome').focus(); }, 30);
  }
  function fecharCriar(){ document.getElementById('criarScrim').classList.remove('open'); document.getElementById('criarModal').classList.remove('open'); }
  function confirmarCriar(){
    if (avAlvo === null) { fecharCriar(); return; }
    var nome = document.getElementById('criarNome').value.trim();
    if (!nome){ window.toast('Informe o nome do produtor'); document.getElementById('criarNome').focus(); return; }
    var loc = document.getElementById('criarLoc').value;
    var idx = avAlvo, a = AV[idx];
    PRODUTORES.push({nome:nome, loc:loc});
    AV.splice(idx, 1); avAlvo = null;
    fecharCriar(); renderAv();
    window.toast('Produtor ' + nome + ' criado · coleta vinculada · ' + a.litros + ' L');
  }

  /* ---------------- Badge de navegação (total pendente) ---------------- */
  function atualizarBadge(){
    var conf = document.querySelectorAll('#secConf [data-conf]').length;
    document.getElementById('navBadge').textContent = conf + AV.length;
  }

  renderAv();

  /* ---------------- Aba inicial via URL (?tab=av|conf) — vinda dos atalhos do painel ---------------- */
  (function(){
    var t = (new URLSearchParams(location.search)).get('tab');
    if (t === 'av' || t === 'avulsas' || t === 'fora-de-rota') mostrar('av');
    else if (t === 'conf' || t === 'conflitos') mostrar('conf');
  })();
