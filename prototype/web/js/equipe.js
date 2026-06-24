/* ===== convite ===== */
  function abrirConvite(){ document.getElementById('conviteScrim').classList.add('open'); document.getElementById('conviteModal').classList.add('open'); }
  function fecharConvite(){ document.getElementById('conviteScrim').classList.remove('open'); document.getElementById('conviteModal').classList.remove('open'); }
  function enviarConvite(){ fecharConvite(); window.toast('Convite enviado por SMS / WhatsApp'); }

  /* ===== pessoas (dados de exemplo) ===== */
  var PESSOAS = [
    { nome:'Antônio Silva', tel:'(34) 9 8123-4567', av:'av-a', ini:'AS', motorista:true,  admin:true,  status:'Ativo',           kind:'ok',   state:'ativo' },
    { nome:'Carla Nunes',   tel:'(34) 9 9550-1180', av:'av-b', ini:'CN', motorista:true,  admin:false, status:'Ativa',           kind:'ok',   state:'ativo' },
    { nome:'Marcos Teles',  tel:'(34) 9 9712-4408', av:'av-c', ini:'MT', motorista:true,  admin:false, status:'Convite enviado', kind:'warn', state:'pendente' },
    { nome:'Lúcia Ramos',   tel:'(34) 9 8841-0092', av:'av-d', ini:'LR', motorista:false, admin:true,  status:'Ativa',           kind:'ok',   state:'ativo' },
    { nome:'José Pereira',  tel:'(34) 9 9333-2210', av:'av-b', ini:'JP', motorista:true,  admin:false, status:'Inativo',         kind:'',     state:'inativo' }
  ];

  var ICO = {
    editar:    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    convite:   '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z"/></svg>',
    desativar: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6 18.4 18.4"/></svg>',
    reativar:  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>'
  };

  function rolesHtml(p){
    var h = '';
    if (p.admin) h += '<span class="badge brand">Admin</span>';
    if (p.motorista) h += '<span class="badge">Motorista</span>';
    return h || '<span class="badge">—</span>';
  }
  function renderPessoas(){
    document.getElementById('pplBody').innerHTML = PESSOAS.map(function(p, idx){
      return '<tr' + (p.state === 'inativo' ? ' style="opacity:.65"' : '') + '>' +
        '<td class="cell-main" data-label="Pessoa"><span class="cell-id"><span class="av round ' + p.av + '">' + p.ini + '</span><span class="t-strong">' + p.nome + '</span></span></td>' +
        '<td data-label="Telefone"><span class="num">' + p.tel + '</span></td>' +
        '<td data-label="Papéis"><span class="roles-cell">' + rolesHtml(p) + '</span></td>' +
        '<td data-label="Status"><span class="badge ' + p.kind + '"><span class="dot"></span>' + p.status + '</span></td>' +
        '<td data-label="Ações"><span class="row-actions"><button type="button" class="iact" aria-label="Ações" aria-haspopup="menu" onclick="abrirMenu(event,' + idx + ')"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg></button></span></td>' +
      '</tr>';
    }).join('');
    var ativos = PESSOAS.filter(function(p){ return p.state === 'ativo'; }).length;
    document.getElementById('pplCount').innerHTML = '<span class="dot"></span>' + ativos + (ativos === 1 ? ' ativa' : ' ativas');
  }

  /* ===== menu de ações por linha (kebab ⋮) — ícone + nome ===== */
  function abrirMenu(ev, idx){
    ev.stopPropagation();
    var p = PESSOAS[idx];
    var acts = [{ lab:'Editar pessoa', ico:ICO.editar, run:function(){ abrirEditar(idx); } }];
    if (p.state === 'pendente') acts.push({ lab:'Reenviar convite', ico:ICO.convite, run:function(){ reenviarConvite(idx); } });
    if (p.state === 'ativo') acts.push({ lab:'Desativar usuário', ico:ICO.desativar, danger:true, run:function(){ desativar(idx); } });
    if (p.state === 'inativo') acts.push({ lab:'Reativar usuário', ico:ICO.reativar, run:function(){ reativar(idx); } });

    var menu = document.getElementById('rowMenu');
    menu.innerHTML = '';
    acts.forEach(function(a){
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rm-item' + (a.danger ? ' danger' : ''); b.setAttribute('role', 'menuitem');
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

  /* ===== editar pessoa (papéis) ===== */
  var edIdx = null;
  function abrirEditar(idx){
    edIdx = idx; var p = PESSOAS[idx];
    document.getElementById('ed-nome').textContent = p.nome;
    document.getElementById('ed-tel').textContent = '+55 ' + p.tel;
    document.getElementById('ed-motorista').checked = !!p.motorista;
    document.getElementById('ed-admin').checked = !!p.admin;
    document.getElementById('editScrim').classList.add('open');
    document.getElementById('editModal').classList.add('open');
  }
  function fecharEditar(){ document.getElementById('editScrim').classList.remove('open'); document.getElementById('editModal').classList.remove('open'); }
  function salvarEditar(){
    if (edIdx != null){
      PESSOAS[edIdx].motorista = document.getElementById('ed-motorista').checked;
      PESSOAS[edIdx].admin = document.getElementById('ed-admin').checked;
      renderPessoas();
    }
    fecharEditar(); window.toast('Alterações salvas');
  }

  /* ===== ações de status ===== */
  function reenviarConvite(idx){ window.toast('Convite reenviado para ' + PESSOAS[idx].nome); }
  function desativar(idx){ var p = PESSOAS[idx]; p.state = 'inativo'; p.status = 'Inativo'; p.kind = ''; renderPessoas(); window.toast(p.nome + ' desativado'); }
  function reativar(idx){ var p = PESSOAS[idx]; p.state = 'ativo'; p.status = 'Ativo'; p.kind = 'ok'; renderPessoas(); window.toast(p.nome + ' reativado'); }

  document.addEventListener('keydown', function(e){ if (e.key === 'Escape'){ fecharConvite(); fecharEditar(); fecharMenu(); } });

  renderPessoas();
