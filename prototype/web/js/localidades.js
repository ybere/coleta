// Página de Localidades — busca na tabela + modal de criação/edição + mapa em tela cheia

  // produtores cadastrados (espelho da página de Produtores; vínculo produtor↔localidade)
  var PRODUTORES = [
    { nome: 'Maria das Graças', loc: 'Sítio Boa Vista' },
    { nome: 'José Pereira',     loc: 'Comunidade Pé de Serra' },
    { nome: 'Antônio Bezerra',  loc: 'Comunidade Pé de Serra' },
    { nome: 'Sítio do Zé',      loc: 'Comunidade Pé de Serra' },
    { nome: 'Pedro Lima',       loc: 'Recanto do Vale' },
    { nome: 'Tereza Andrade',   loc: 'Bairro Rural Ipê' }
  ];

  // ---- busca (filtra as linhas da tabela) ----
  function filtrarLocalidades(){
    var q = (document.getElementById('locBusca').value || '').toLowerCase().trim();
    var visiveis = 0;
    document.querySelectorAll('#locTbody tr').forEach(function (tr) {
      var ok = !q || tr.textContent.toLowerCase().indexOf(q) >= 0;
      tr.style.display = ok ? '' : 'none';
      if (ok) visiveis++;
    });
    document.getElementById('locVazio').style.display = visiveis ? 'none' : 'block';
  }

  // ---- modal de localidade (criação + edição) ----
  var locMode = 'novo';
  var locProds = [];
  var MAP_IC_PIN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';
  var MAP_IC_OK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  var BASE_LAT = -21.1357, BASE_LNG = -45.0128, SC = 0.0000075;
  var mapTx = 0, mapTy = 0;

  function openLoc(){ document.getElementById('locScrim').classList.add('open'); document.getElementById('locModal').classList.add('open'); setTimeout(function(){ document.getElementById('locNome').focus(); }, 60); }
  function fecharLoc(){ document.getElementById('locScrim').classList.remove('open'); document.getElementById('locModal').classList.remove('open'); }

  function allProdutores(){ return PRODUTORES.map(function (p) { return p.nome; }); }
  function produtoresDaLoc(loc){
    return PRODUTORES.filter(function (p) { return p.loc === loc; }).map(function (p) { return p.nome; });
  }
  function iniciais(nome){
    var p = nome.trim().split(/\s+/);
    return (((p[0] || '')[0] || '') + ((p[p.length - 1] || '')[0] || '')).toUpperCase();
  }
  function rebuildAddSelect(){
    var sel = document.getElementById('locProdAdd');
    var livres = allProdutores().filter(function (n) { return locProds.indexOf(n) < 0; });
    if (!livres.length){ sel.innerHTML = '<option value="">Todos os produtores já vinculados</option>'; sel.disabled = true; }
    else { sel.disabled = false; sel.innerHTML = livres.map(function (n) { return '<option>' + n + '</option>'; }).join(''); }
  }
  function renderLocProds(){
    document.getElementById('locProdList').innerHTML = locProds.map(function (n) {
      var safe = n.replace(/'/g, "\\'");
      return '<span class="chip"><span class="av-mini">' + iniciais(n) + '</span>' + n +
        '<button type="button" aria-label="Remover ' + n + '" onclick="removerProdLoc(\'' + safe + '\')">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></span>';
    }).join('');
    rebuildAddSelect();
  }
  function addProdLoc(){
    var sel = document.getElementById('locProdAdd');
    if (sel.disabled || !sel.value) return;
    if (locProds.indexOf(sel.value) < 0){ locProds.push(sel.value); renderLocProds(); window.toast(sel.value + ' vinculado'); }
  }
  function removerProdLoc(n){
    locProds = locProds.filter(function (x) { return x !== n; });
    renderLocProds();
    window.toast(n + ' removido');
  }

  // estado do pino (coordenada coletada, nunca exibida)
  function setMapState(temPino){
    var btn = document.getElementById('locMapBtn');
    if (temPino){
      btn.classList.add('is-set');
      document.getElementById('locMapState').textContent = 'Localização definida no mapa';
      document.getElementById('locMapSub').textContent = 'Toque para reposicionar o pino';
      document.getElementById('locMapIc').innerHTML = MAP_IC_OK;
    } else {
      btn.classList.remove('is-set');
      document.getElementById('locMapState').textContent = 'Definir ponto no mapa';
      document.getElementById('locMapSub').textContent = 'Abre o mapa em tela cheia para marcar o local exato';
      document.getElementById('locMapIc').innerHTML = MAP_IC_PIN;
    }
  }

  function abrirLoc(){
    locMode = 'novo';
    document.getElementById('locNome').value = '';
    document.getElementById('locEnd').value = '';
    document.getElementById('locLead').textContent = 'Um ponto de parada da rota. Pode ter um ou vários produtores.';
    document.getElementById('locTitle').textContent = 'Nova localidade';
    document.getElementById('locSave').textContent = 'Salvar localidade';
    locProds = [];
    mapTx = 0; mapTy = 0;
    document.getElementById('locLat').value = '';
    document.getElementById('locLng').value = '';
    setMapState(false);
    renderLocProds();
    openLoc();
  }
  function editarLoc(btn){
    locMode = 'editar';
    var tr = btn.closest('tr');
    var elN = tr.querySelector('.t-strong');
    var nome = elN ? elN.textContent.trim() : '';
    document.getElementById('locNome').value = nome;
    document.getElementById('locEnd').value = '';
    document.getElementById('locLead').textContent = 'Edite os dados, ajuste o ponto no mapa e gerencie os produtores vinculados.';
    document.getElementById('locTitle').textContent = 'Editar localidade';
    document.getElementById('locSave').textContent = 'Salvar alterações';
    locProds = produtoresDaLoc(nome);
    // localidade existente já possui ponto: deriva um pan determinístico p/ a coordenada
    var h = 0; for (var i = 0; i < nome.length; i++){ h = (h * 31 + nome.charCodeAt(i)) % 100000; }
    mapTx = (h % 600) - 300; mapTy = ((Math.floor(h / 7)) % 600) - 300;
    captura();
    setMapState(true);
    renderLocProds();
    openLoc();
  }
  function salvarLoc(){
    var nome = document.getElementById('locNome').value.trim();
    if (!nome){ document.getElementById('locNome').focus(); window.toast('Informe o nome da localidade'); return; }
    fecharLoc();
    window.toast(locMode === 'editar' ? 'Localidade atualizada' : 'Localidade criada');
  }

  // ---- mapa em tela cheia ----
  function aplicarGrid(){ document.getElementById('mapGrid').style.transform = 'translate(' + mapTx + 'px,' + mapTy + 'px)'; }
  function captura(){
    // grava a coordenada exata sob o pino central; permanece oculta na UI
    document.getElementById('locLat').value = (BASE_LAT - mapTy * SC).toFixed(6);
    document.getElementById('locLng').value = (BASE_LNG - mapTx * SC).toFixed(6);
  }
  function abrirMapa(){
    var fs = document.getElementById('mapFs');
    fs.classList.add('open'); fs.setAttribute('aria-hidden', 'false');
    aplicarGrid();
  }
  function cancelarMapa(){
    var fs = document.getElementById('mapFs');
    fs.classList.remove('open'); fs.setAttribute('aria-hidden', 'true');
  }
  function confirmarMapa(){ captura(); setMapState(true); cancelarMapa(); window.toast('Localização capturada'); }
  function localizarMapa(){ mapTx = 0; mapTy = 0; aplicarGrid(); window.toast('Centralizado na sede do laticínio'); }

  // arraste do mapa (pan) — recalcula a coordenada interna
  (function(){
    var mc = document.getElementById('mapCanvas');
    if (!mc) return;
    var dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    mc.addEventListener('pointerdown', function (e) { dragging = true; sx = e.clientX; sy = e.clientY; ox = mapTx; oy = mapTy; mc.classList.add('grabbing'); try { mc.setPointerCapture(e.pointerId); } catch (_) {} });
    mc.addEventListener('pointermove', function (e) { if (!dragging) return; mapTx = ox + (e.clientX - sx); mapTy = oy + (e.clientY - sy); aplicarGrid(); });
    function fim(){ dragging = false; mc.classList.remove('grabbing'); }
    mc.addEventListener('pointerup', fim);
    mc.addEventListener('pointercancel', fim);
    var busca = document.getElementById('mapBusca');
    if (busca) busca.addEventListener('keydown', function (e) {
      if (e.key === 'Enter'){ e.preventDefault(); mapTx = Math.floor(Math.random() * 500 - 250); mapTy = Math.floor(Math.random() * 500 - 250); aplicarGrid(); window.toast('Local aproximado — arraste para ajustar'); }
    });
  })();

  // busca da tabela
  document.getElementById('locBusca').addEventListener('input', filtrarLocalidades);

  // Esc fecha o mapa (se aberto) ou o modal
  document.addEventListener('keydown', function(e){
    if (e.key !== 'Escape') return;
    if (document.getElementById('mapFs').classList.contains('open')) cancelarMapa();
    else fecharLoc();
  });
