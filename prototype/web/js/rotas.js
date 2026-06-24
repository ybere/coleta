function abrirRota(slug){ location.href = 'rota-detalhe.html?rota=' + slug; }
  // acessibilidade: Enter/Espaço abre a rota focada (ignora quando o foco está no kebab)
  document.querySelectorAll('.rota-row').forEach(function(tr){
    tr.addEventListener('keydown', function(e){ if((e.key === 'Enter' || e.key === ' ') && e.target === tr){ e.preventDefault(); tr.click(); } });
  });

  // ===== Menu de ações por rota (kebab) =====
  var ICO = {
    ver:      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    hist:     '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v4l3 2"/></svg>',
    finalizar:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
    reabrir:  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>'
  };
  function abrirMenu(ev, slug, kind){
    ev.stopPropagation();
    var acts = [
      { lab:'Ver detalhes', ico:ICO.ver, run:function(){ abrirRota(slug); } },
      { lab:'Ver histórico', ico:ICO.hist, run:function(){ location.href = 'historico.html?rota=' + slug; } }
    ];
    if (kind === 'warn' || kind === 'danger') acts.push({ lab:'Finalizar pelo laticínio', ico:ICO.finalizar, run:function(){ window.toast('Rota finalizada pelo laticínio (protótipo)'); } });
    if (kind === 'ok') acts.push({ lab:'Reabrir rota', ico:ICO.reabrir, run:function(){ window.toast('Rota reaberta (protótipo)'); } });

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
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape') fecharMenu(); });
